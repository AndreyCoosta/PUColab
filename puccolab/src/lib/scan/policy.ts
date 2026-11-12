import { DANGEROUS_EXTENSIONS, extension } from "@/lib/files";
import type { ScanStatus } from "@/lib/types";

/**
 * Regras da verificação de arquivos. Funções puras (sem rede), usadas pelo servidor em
 * src/lib/scan/process.ts e cobertas por testes.
 *
 * A verificação tem duas etapas:
 * 1. `inspect`: o próprio servidor abre o arquivo e confere se o conteúdo bate com a extensão,
 *    se não é um executável disfarçado e, em ZIP/DOCX/PPTX, o que vai dentro.
 * 2. `decide`: aplica o resultado dos antivírus do VirusTotal, com limites por nível de risco.
 */

export type { ScanStatus };
export type Verdict = { status: "clean" | "blocked"; reason: string | null };
/** Contagem de antivírus por resultado, como o VirusTotal devolve em `stats`. */
export type EngineStats = { malicious?: number; suspicious?: number; [result: string]: number | undefined };

export type Risk = "high" | "medium" | "low";

/**
 * Risco de cada tipo aceito:
 * - ZIP: pode carregar qualquer coisa e é o formato mais usado para espalhar malware.
 * - PDF, DOCX, PPTX: podem ter scripts, objetos embutidos e exploits do leitor.
 * - Imagens e TXT: na prática não executam nada; um alarme isolado costuma ser falso positivo.
 */
export const RISK: Record<string, Risk> = {
  zip: "high",
  pdf: "medium",
  docx: "medium",
  pptx: "medium",
  png: "low",
  jpg: "low",
  jpeg: "low",
  webp: "low",
  txt: "low",
};

/** A partir de quantos antivírus o arquivo é bloqueado, por nível de risco. */
export const LIMITS: Record<Risk, { malicious: number; suspicious: number }> = {
  high: { malicious: 1, suspicious: 2 },
  medium: { malicious: 2, suspicious: Infinity },
  low: { malicious: 3, suspicious: Infinity },
};

/** Acima disso, um ZIP é tratado como "bomba" (descompacta para um tamanho absurdo). */
const MAX_UNZIPPED_BYTES = 1024 * 1024 * 1024; // 1 GB
const MAX_ZIP_ENTRIES = 5000;

const blocked = (reason: string): Verdict => ({ status: "blocked", reason });

export function decide(fileName: string, stats: EngineStats, sandboxMalicious = false): Verdict {
  const limit = LIMITS[RISK[extension(fileName)] ?? "high"];
  const malicious = stats.malicious ?? 0;
  const suspicious = stats.suspicious ?? 0;
  if (sandboxMalicious) return blocked("A análise em sandbox do VirusTotal classificou o arquivo como malicioso.");
  if (malicious >= limit.malicious) {
    return blocked(
      malicious === 1
        ? "1 antivírus identificou o arquivo como malicioso."
        : `${malicious} antivírus identificaram o arquivo como malicioso.`,
    );
  }
  if (suspicious >= limit.suspicious) return blocked(`${suspicious} antivírus marcaram o arquivo como suspeito.`);
  return { status: "clean", reason: null };
}

// ========== Etapa 1: inspeção do conteúdo ==========

const bytesOf = (s: string) => [...s].map((c) => c.charCodeAt(0));
const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Executáveis reconhecidos pelos primeiros bytes, qualquer que seja a extensão. */
function isExecutable(b: Uint8Array) {
  return (
    startsWith(b, [0x4d, 0x5a]) || // "MZ": Windows (.exe, .dll, .scr...)
    startsWith(b, [0x7f, 0x45, 0x4c, 0x46]) || // ELF: Linux
    [
      [0xfe, 0xed, 0xfa, 0xce],
      [0xfe, 0xed, 0xfa, 0xcf],
      [0xce, 0xfa, 0xed, 0xfe],
      [0xcf, 0xfa, 0xed, 0xfe],
    ].some((sig) => startsWith(b, sig)) // Mach-O: macOS
  );
}

const ZIP_SIG = [0x50, 0x4b, 0x03, 0x04]; // "PK\3\4"

/** O conteúdo tem a "assinatura" do formato que a extensão promete? */
const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  pdf: (b) => startsWith(b, bytesOf("%PDF-")),
  png: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  webp: (b) => startsWith(b, bytesOf("RIFF")) && startsWith(b, bytesOf("WEBP"), 8),
  zip: (b) => startsWith(b, ZIP_SIG),
  docx: (b) => startsWith(b, ZIP_SIG),
  pptx: (b) => startsWith(b, ZIP_SIG),
  // Texto não tem byte nulo, exceto em UTF-16 (o "Unicode" do Bloco de Notas), que começa com BOM.
  txt: (b) => startsWith(b, [0xff, 0xfe]) || startsWith(b, [0xfe, 0xff]) || !b.subarray(0, 8192).includes(0),
};

export type ZipEntry = { name: string; encrypted: boolean; size: number };

/**
 * Lista os arquivos de um ZIP lendo o diretório central (sem descompactar nada).
 * Devolve null se o ZIP estiver corrompido ou for ZIP64 (desnecessário até 20 MB).
 */
export function zipEntries(b: Uint8Array): ZipEntry[] | null {
  if (b.length < 22) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // Registro de fim do diretório central: nos últimos 22 bytes + até 64 KB de comentário.
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (count === 0xffff || p === 0xffffffff) return null;

  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || view.getUint32(p, true) !== 0x02014b50) return null;
    const flags = view.getUint16(p + 8, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    if (size === 0xffffffff || p + 46 + nameLen > b.length) return null;
    // Bit 11: nome em UTF-8. Sem ele, o nome vem numa codificação antiga; a extensão é ASCII de todo jeito.
    const name = new TextDecoder(flags & 0x800 ? "utf-8" : "latin1").decode(b.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name, encrypted: (flags & 1) === 1, size });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Partes que todo DOCX/PPTX de verdade tem (um ZIP qualquer renomeado não tem). */
const REQUIRED_PARTS: Record<"zip" | "docx" | "pptx", string[]> = {
  zip: [],
  docx: ["[Content_Types].xml", "word/document.xml"],
  pptx: ["[Content_Types].xml", "ppt/presentation.xml"],
};

/** Regras para o que vai dentro de ZIP, DOCX e PPTX (os dois últimos também são ZIP). */
export function inspectZip(entries: ZipEntry[], kind: "zip" | "docx" | "pptx"): string | null {
  if (entries.length === 0) return "O arquivo compactado está vazio.";
  if (entries.length > MAX_ZIP_ENTRIES) return "O arquivo compactado tem arquivos demais para ser verificado.";
  let total = 0;
  for (const e of entries) {
    total += e.size;
    if (e.encrypted) return "O arquivo tem conteúdo protegido por senha, que o antivírus não consegue verificar.";
    if (e.name.endsWith("/")) continue; // pasta
    const ext = extension(e.name);
    const shown = e.name.split("/").pop();
    if (DANGEROUS_EXTENSIONS.has(ext)) {
      return `O arquivo contém "${shown}", um tipo não permitido (executável, script, atalho, macro ou compactado).`;
    }
    if (ext === "zip") return "ZIP dentro de ZIP não é aceito: envie os arquivos num ZIP só.";
    if (kind !== "zip" && /(^|\/)vbaproject\.bin$/i.test(e.name)) return "O documento contém macros, que não são permitidas.";
    if (kind !== "zip" && /(^|\/)activex\//i.test(e.name)) return "O documento contém controles ActiveX, que não são permitidos.";
  }
  if (total > MAX_UNZIPPED_BYTES) return "O arquivo compactado descompacta para um tamanho grande demais.";

  const names = new Set(entries.map((e) => e.name));
  if (!REQUIRED_PARTS[kind].every((n) => names.has(n))) return `O arquivo não é um .${kind} válido.`;
  return null;
}

/** Inspeção local do arquivo. Devolve o motivo do bloqueio, ou null se pode seguir para o antivírus. */
export function inspect(bytes: Uint8Array, fileName: string): string | null {
  const ext = extension(fileName);
  if (DANGEROUS_EXTENSIONS.has(ext) || !RISK[ext]) return "Tipo de arquivo não permitido.";
  if (bytes.length === 0) return "O arquivo está vazio.";
  if (isExecutable(bytes)) return "O arquivo é um programa executável, o que não é permitido.";
  if (!SIGNATURES[ext](bytes)) return `O conteúdo não corresponde a um arquivo .${ext}.`;
  if (ext === "zip" || ext === "docx" || ext === "pptx") {
    const entries = zipEntries(bytes);
    if (!entries) return "Não foi possível abrir o arquivo compactado para verificação.";
    return inspectZip(entries, ext);
  }
  return null;
}
