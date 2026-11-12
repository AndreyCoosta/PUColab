export type Comment = { id: string; authorId: string; author: string; body: string; date: string; score: number };

type Base = {
  id: string;
  authorId: string;
  subjectCode: string;
  subjectName: string;
  title: string;
  author: string;
  date: string;
  score: number;
  comments: Comment[];
  /** Publicação de teste: só admins veem (área de testes). */
  isTest: boolean;
  /** Suspensa pela moderação: some para o público; autor e admins veem com o motivo. */
  suspended: { at: string; reason: string | null } | null;
};
export type Material = Base & {
  kind: "material";
  docType: string;
  description: string;
  pages: number | null;
  downloads: number;
  filePath: string | null;
  fileName: string | null;
  /** Verificação do arquivo (VirusTotal). Só o autor vê o material enquanto não está "clean". */
  scanStatus: ScanStatus;
  /** Motivo do bloqueio, quando scanStatus é "blocked". */
  scanReason: string | null;
};
export type ScanStatus = "pending" | "clean" | "blocked";
export type Post = Base & { kind: "post"; tag: string; body: string };
export type Item = Material | Post;
export type Subject = { code: string; name: string; dept: string };
export type Profile = { id: string; displayName: string; isAdmin: boolean };
