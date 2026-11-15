export type Comment = {
  id: string;
  authorId: string;
  author: string;
  /** Autor com vínculo de professor (profiles.role). */
  authorIsProfessor: boolean;
  /** Pontos de honra do autor (0020); null para professor (0025) ou sem perfil (autor apagado): sem selo. */
  authorPoints: number | null;
  body: string;
  date: string;
  score: number;
  /** Removido pela moderação (só o autor e os admins recebem o comentário). */
  removed: { at: string; reasons: string[]; note: string | null } | null;
};

/** Remoção pela moderação: quando, motivos confirmados e justificativa. */
export type Removal = NonNullable<Comment["removed"]>;

type Base = {
  id: string;
  authorId: string;
  subjectCode: string;
  subjectName: string;
  title: string;
  author: string;
  /** Autor com vínculo de professor: tag no nome e selo de verificado no post. */
  authorIsProfessor: boolean;
  /** Pontos de honra do autor (0020); null para professor (0025) ou sem perfil (autor apagado): sem selo. */
  authorPoints: number | null;
  date: string;
  score: number;
  /** Comentários: só vêm ao abrir a publicação (no feed, só a contagem). */
  comments: Comment[];
  /** Publicação de teste: só admins veem (área de testes). */
  isTest: boolean;
  /** Suspensa pela moderação: some para o público; autor e admins veem com o motivo. */
  suspended: { at: string; reason: string | null } | null;
  /** Removida pela moderação (escondida): autor e admins veem com motivos e justificativa. */
  removed: Removal | null;
  /** Quantos comentários a publicação tem (vale também quando `comments` ainda não veio). */
  commentCount: number;
  /** `comments` já foi carregado (página da publicação). */
  commentsLoaded: boolean;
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
export type Profile = {
  id: string;
  displayName: string;
  /** Vínculo com a PUC (aluno, ex_aluno, professor) ou null. */
  role: string | null;
  /** Curso (aluno e ex-aluno) e período (só aluno), informados no cadastro. */
  course: string | null;
  period: number | null;
  /** Departamentos do professor (cadastro); vazio para os outros. */
  departments: string[];
  /** Permissão de admin (0013). */
  isAdmin: boolean;
};

/** Professor ou admin: pode marcar eventos no calendário (0014). */
export const canManageCalendar = (p: Profile | null) => !!p && (p.role === "professor" || p.isAdmin);

export type CalendarKind = "prova" | "monitoria" | "entrega" | "aula" | "outro";
export type Recurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
export type EventColor = "tomate" | "flamingo" | "tangerina" | "banana" | "salvia" | "manjericao" | "pavao" | "mirtilo" | "lavanda" | "uva" | "grafite";
export type CalendarEvent = {
  id: string;
  /** Disciplina (prova, monitoria, entrega, outro); null na atividade complementar. */
  subjectCode: string | null;
  /** Departamento da atividade complementar (kind "aula", 0026); null nos outros tipos. */
  dept: string | null;
  kind: CalendarKind;
  title: string | null;
  startsAt: string;
  /** Fim (exclusivo no dia inteiro: meia-noite do dia seguinte ao último). */
  endsAt: string | null;
  allDay: boolean;
  recurrence: Recurrence;
  /** Último dia da repetição ("aaaa-mm-dd"), ou null para sempre. */
  recurrenceUntil: string | null;
  location: string | null;
  description: string | null;
  meetingUrl: string | null;
  /** Cor escolhida; null usa a cor do tipo. */
  color: EventColor | null;
  createdBy: string;
};
