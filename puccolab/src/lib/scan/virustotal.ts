import type { EngineStats } from "@/lib/scan/policy";

/**
 * Cliente mínimo da API v3 do VirusTotal (plano gratuito). Só roda no servidor: a chave
 * fica em VIRUSTOTAL_API_KEY, sem o prefixo NEXT_PUBLIC_, e nunca chega ao navegador.
 *
 * Limites do plano gratuito: 4 requisições por minuto, 500 por dia, 15,5 mil por mês e
 * arquivos de até 32 MB no envio direto (o bucket já limita a 20 MB).
 */
const API = "https://www.virustotal.com/api/v3";

/** O VirusTotal respondeu 429: estourou a cota. O item continua na fila e é tentado depois. */
export class RateLimited extends Error {
  constructor() {
    super("Cota do VirusTotal esgotada no momento");
  }
}

async function vt(path: string, init: RequestInit = {}) {
  const key = process.env.VIRUSTOTAL_API_KEY;
  if (!key) throw new Error("VIRUSTOTAL_API_KEY não está configurada");
  const res = await fetch(API + path, {
    ...init,
    headers: { "x-apikey": key, accept: "application/json", ...init.headers },
    cache: "no-store",
  });
  if (res.status === 429) throw new RateLimited();
  return res;
}

async function fail(res: Response, what: string): Promise<never> {
  throw new Error(`VirusTotal (${what}) respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export type KnownFile = { stats: EngineStats; sandboxMalicious: boolean };

/**
 * Procura o arquivo pelo SHA-256. Se alguém já enviou o mesmo arquivo ao VirusTotal, o
 * resultado vem na hora e não gasta envio. Devolve null se o arquivo é desconhecido.
 */
export async function lookupFile(sha256: string): Promise<KnownFile | null> {
  const res = await vt(`/files/${sha256}`);
  if (res.status === 404) return null;
  if (!res.ok) await fail(res, "consulta");
  const { data } = await res.json();
  const attrs = data?.attributes ?? {};
  // Conhecido, mas sem análise concluída ainda: trata como desconhecido e envia.
  if (!attrs.last_analysis_date || !attrs.last_analysis_stats) return null;
  const verdicts = Object.values(attrs.sandbox_verdicts ?? {}) as { category?: string }[];
  return {
    stats: attrs.last_analysis_stats,
    sandboxMalicious: verdicts.some((v) => v.category === "malicious"),
  };
}

/** Envia o arquivo para análise. Devolve o id da análise, que fica pronta em segundos ou minutos. */
export async function uploadFile(bytes: Uint8Array, fileName: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([bytes as BlobPart]), fileName);
  const res = await vt("/files", { method: "POST", body: form });
  if (!res.ok) await fail(res, "envio");
  const { data } = await res.json();
  if (!data?.id) throw new Error("VirusTotal não devolveu o id da análise");
  return data.id as string;
}

/** A análise não existe mais no VirusTotal: o arquivo precisa ser enviado de novo. */
export class AnalysisNotFound extends Error {}

/** Situação de uma análise: null enquanto ela está na fila ou rodando. */
export async function getAnalysis(id: string): Promise<EngineStats | null> {
  const res = await vt(`/analyses/${encodeURIComponent(id)}`);
  if (res.status === 404) throw new AnalysisNotFound(id);
  if (!res.ok) await fail(res, "análise");
  const { data } = await res.json();
  const attrs = data?.attributes ?? {};
  return attrs.status === "completed" ? (attrs.stats as EngineStats) : null;
}
