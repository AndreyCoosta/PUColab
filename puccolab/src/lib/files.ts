/** Bucket do Supabase Storage com os arquivos dos materiais (privado desde a migração 0005). */
export const MATERIALS_BUCKET = "materials";

/**
 * Tipo do arquivo pela extensão, nos mesmos valores aceitos pelo bucket (migração 0002).
 * O navegador nem sempre informa um tipo aceito: ZIP no Windows vem como
 * "application/x-zip-compressed" e DOCX pode vir vazio, e o Storage recusaria o envio.
 */
export const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/**
 * Extensões proibidas em qualquer lugar: no envio e dentro de ZIP, DOCX e PPTX.
 * São executáveis, scripts que o Windows roda com dois cliques, atalhos, instaladores,
 * documentos com macro e imagens de disco/arquivos compactados que não dá para inspecionar.
 */
export const DANGEROUS_EXTENSIONS = new Set([
  // executáveis e bibliotecas
  "exe", "dll", "com", "scr", "pif", "cpl", "sys", "drv", "ocx", "msi", "msp", "msix", "appx",
  "apk", "app", "dmg", "pkg", "deb", "rpm",
  // scripts que rodam com dois cliques
  "bat", "cmd", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "jar", "reg",
  "msc", "scf", "inf", "chm", "gadget", "application",
  // atalhos
  "lnk", "url", "appref-ms",
  // Office com macro
  "docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "potm", "ppam", "ppsm", "sldm",
  // imagens de disco e compactados que o servidor não consegue abrir
  "iso", "img", "vhd", "vhdx", "rar", "7z", "cab", "arj", "ace", "gz", "tgz", "bz2", "xz", "tar",
]);

/** Extensão em minúsculas. Ignora pontos e espaços no fim, como o Windows faz ("a.exe." roda). */
export function extension(name: string): string {
  const clean = name.trim().replace(/[.\s]+$/, "");
  const dot = clean.lastIndexOf(".");
  return dot > 0 ? clean.slice(dot + 1).toLowerCase() : "";
}

export function fileType(name: string): string | undefined {
  return FILE_TYPES[extension(name)];
}

/** Mensagem para um arquivo que não pode ser enviado, ou null se a extensão é aceita. */
export function fileRejection(name: string): string | null {
  const ext = extension(name);
  if (DANGEROUS_EXTENSIONS.has(ext)) return "Arquivos executáveis, scripts e compactados que não sejam ZIP não são permitidos.";
  if (!FILE_TYPES[ext]) return "Tipo de arquivo não aceito. Envie PDF, imagem, TXT, ZIP, DOCX ou PPTX.";
  return null;
}
