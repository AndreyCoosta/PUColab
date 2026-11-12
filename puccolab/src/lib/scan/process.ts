import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { MATERIALS_BUCKET } from "@/lib/files";
import { decide, inspect, type ScanStatus, type Verdict } from "@/lib/scan/policy";
import { AnalysisNotFound, getAnalysis, lookupFile, RateLimited, uploadFile } from "@/lib/scan/virustotal";

/** Intervalo mínimo entre duas consultas ao VirusTotal para o mesmo item (cota de 4/min). */
const RECHECK_MS = 15_000;

export type ScanState = { status: ScanStatus; reason: string | null };

type Admin = ReturnType<typeof createAdminClient>;
type Row = {
  id: string;
  file_path: string | null;
  file_name: string | null;
  scan_status: ScanStatus;
  scan_reason: string | null;
  scan_analysis_id: string | null;
};

const PENDING: ScanState = { status: "pending", reason: null };

/**
 * Avança a verificação de um material, um passo por chamada:
 * 1ª chamada: baixa o arquivo, inspeciona, consulta o hash e, se o VirusTotal não o conhece, envia.
 * Chamadas seguintes: consulta a análise até ficar pronta e grava o resultado.
 * Pode ser chamada à vontade (pela página do material e pelo cron): no máximo uma consulta
 * ao VirusTotal a cada 15 s por item, e duas chamadas ao mesmo tempo não enviam o arquivo duas vezes.
 */
export async function processScan(itemId: string): Promise<ScanState | null> {
  const db = createAdminClient();
  const { data: item } = await db
    .from("items")
    .select("id, file_path, file_name, scan_status, scan_reason, scan_analysis_id")
    .eq("id", itemId)
    .eq("kind", "material")
    .maybeSingle<Row>();
  if (!item) return null;
  if (item.scan_status !== "pending") return { status: item.scan_status, reason: item.scan_reason };

  // Reserva o item: só passa quem conseguir atualizar scan_checked_at (nulo ou com mais de 15 s).
  const now = new Date();
  const cutoff = new Date(now.getTime() - RECHECK_MS).toISOString();
  const { data: claimed } = await db
    .from("items")
    .update({ scan_checked_at: now.toISOString() })
    .eq("id", itemId)
    .eq("scan_status", "pending")
    .or(`scan_checked_at.is.null,scan_checked_at.lt."${cutoff}"`)
    .select("id");
  if (!claimed?.length) return PENDING;

  try {
    const verdict = item.scan_analysis_id ? await poll(item.scan_analysis_id, item) : await start(db, item);
    if (!verdict) return PENDING;
    await finish(db, item, verdict);
    return verdict;
  } catch (e) {
    // Análise perdida no VirusTotal: recomeça do zero na próxima chamada.
    if (e instanceof AnalysisNotFound) {
      await db.from("items").update({ scan_analysis_id: null }).eq("id", itemId);
    } else if (!(e instanceof RateLimited)) {
      // Cota esgotada ou falha de rede: o item continua na fila e é tentado de novo depois.
      console.error(`[scan] item ${itemId}:`, e);
    }
    return PENDING;
  }
}

async function start(db: Admin, item: Row): Promise<Verdict | null> {
  if (!item.file_path || !item.file_name) return { status: "blocked", reason: "Material sem arquivo." };
  const { data: blob, error } = await db.storage.from(MATERIALS_BUCKET).download(item.file_path);
  if (error || !blob) return { status: "blocked", reason: "O arquivo não foi encontrado no armazenamento." };
  const bytes = new Uint8Array(await blob.arrayBuffer());

  const problem = inspect(bytes, item.file_name);
  if (problem) return { status: "blocked", reason: problem };

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await db.from("items").update({ file_sha256: sha256 }).eq("id", item.id);

  const known = await lookupFile(sha256);
  if (known) return decide(item.file_name, known.stats, known.sandboxMalicious);

  const analysisId = await uploadFile(bytes, item.file_name);
  await db.from("items").update({ scan_analysis_id: analysisId }).eq("id", item.id);
  return null;
}

async function poll(analysisId: string, item: Row): Promise<Verdict | null> {
  const stats = await getAnalysis(analysisId);
  return stats ? decide(item.file_name ?? "", stats) : null;
}

async function finish(db: Admin, item: Row, verdict: Verdict) {
  await db
    .from("items")
    .update({ scan_status: verdict.status, scan_reason: verdict.reason, scan_analysis_id: null })
    .eq("id", item.id);
  // Arquivo bloqueado sai do bucket: ninguém consegue baixá-lo nem pela chave secreta depois.
  if (verdict.status === "blocked" && item.file_path) {
    await db.storage.from(MATERIALS_BUCKET).remove([item.file_path]);
  }
}

/** Processa os pendentes mais antigos. Usado pelo cron; poucos por vez por causa da cota. */
export async function processQueue(limit = 3) {
  const db = createAdminClient();
  const { data } = await db
    .from("items")
    .select("id")
    .eq("kind", "material")
    .eq("scan_status", "pending")
    .order("scan_checked_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  const results: Record<string, ScanStatus | "skipped"> = {};
  for (const { id } of data ?? []) {
    const state = await processScan(id);
    results[id] = state?.status ?? "skipped";
  }
  return results;
}
