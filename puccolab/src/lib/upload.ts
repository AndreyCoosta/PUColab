/**
 * Envio de arquivo para o Storage do Supabase com progresso e cancelamento.
 *
 * O `storage.upload` da biblioteca usa fetch, que não informa quanto já foi enviado. Aqui o envio
 * vai pela mesma rota (POST /storage/v1/object/<bucket>/<caminho>), com as mesmas regras de acesso
 * (RLS do bucket), mas por XMLHttpRequest: `upload.onprogress` dá o andamento e `abort()` cancela.
 */
export type UploadResult = { ok: true } | { ok: false; aborted: boolean };

type Options = {
  bucket: string;
  path: string;
  file: File;
  contentType: string;
  /** Token da sessão (o RLS do bucket confere quem está enviando). */
  token: string;
  /** Fração enviada, de 0 a 1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

export function uploadWithProgress({ bucket, path, file, contentType, token, onProgress, signal }: Options): Promise<UploadResult> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ ok: false, aborted: true });
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${encoded}`);
    xhr.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    xhr.setRequestHeader("authorization", `Bearer ${token}`);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=3600");

    const onAbort = () => xhr.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const done = (result: UploadResult) => {
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => done(xhr.status >= 200 && xhr.status < 300 ? { ok: true } : { ok: false, aborted: false });
    xhr.onerror = () => done({ ok: false, aborted: false });
    xhr.onabort = () => done({ ok: false, aborted: true });
    xhr.send(file);
  });
}

/** Tamanho legível: "850 KB", "3,4 MB". */
export function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
