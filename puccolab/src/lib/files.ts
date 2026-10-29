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

export function fileType(name: string): string | undefined {
  return FILE_TYPES[name.split(".").pop()?.toLowerCase() ?? ""];
}
