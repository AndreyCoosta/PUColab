"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import { fileRejection, fileType, MATERIALS_BUCKET } from "@/lib/files";
import { uploadWithProgress } from "@/lib/upload";
import type { Comment, Item, Profile, ScanStatus, Subject } from "@/lib/types";
import type { ReportReason, ReportTarget } from "@/lib/reports";
import type { CompletedSubject } from "@/lib/completed";

type AuthorRow = { display_name: string | null; role: string | null; honor_points: number | null };
type CommentRow = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  score: number;
  profiles: AuthorRow | null;
};
type ItemRow = {
  id: string;
  kind: "material" | "post";
  subject_code: string;
  title: string;
  body: string;
  author_id: string;
  doc_type: string | null;
  tag: string | null;
  pages: number | null;
  downloads: number;
  score: number;
  created_at: string;
  file_path: string | null;
  file_name: string | null;
  scan_status: ScanStatus;
  scan_reason: string | null;
  subjects: { name: string } | null;
  profiles: AuthorRow | null;
  /** Completo na página da publicação; no feed, só a contagem ([{ count }]). */
  comments: CommentRow[] | { count: number }[];
};

// O "!fk" escolhe a relação: items também chega em profiles via votes e saved_items,
// e sem a dica o PostgREST responde 300 (relação ambígua).
const COMMENT_COLS = "id, author_id, body, created_at, score, profiles!comments_author_id_fkey(display_name, role, honor_points)";
const BASE_COLS = `id, kind, subject_code, title, body, author_id, doc_type, tag, pages, downloads, score,
  created_at, file_path, file_name, scan_status, scan_reason, subjects(name), profiles!items_author_id_fkey(display_name, role, honor_points)`;
/** Publicação completa, com os comentários (página da publicação). */
const ITEM_COLS = `${BASE_COLS}, comments(${COMMENT_COLS})`;
/** Feed: sem os comentários, só quantos são. */
const LIST_COLS = `${BASE_COLS}, comments(count)`;

/** Publicações por página no feed. */
export const FEED_PAGE = 15;

/** Filtros e ordem de uma lista do feed (mesmos parâmetros de public.feed_page, 0024). */
export type FeedParams = {
  kind?: Item["kind"] | null;
  subject?: string | null;
  /** Só estes ids (Salvos). */
  ids?: string[] | null;
  query?: string;
  sort: "hot" | "new" | "top";
};

/** Junta o que chegou ao que já estava carregado, sem perder comentários já buscados. */
function mergeItems(current: Item[], incoming: Item[]): Item[] {
  const byId = new Map(current.map((i) => [i.id, i]));
  for (const it of incoming) {
    const old = byId.get(it.id);
    byId.set(it.id, old?.commentsLoaded && !it.commentsLoaded ? { ...it, comments: old.comments, commentsLoaded: true } : it);
  }
  return [...byId.values()];
}

function toComment(c: CommentRow): Comment {
  return {
    id: c.id,
    authorId: c.author_id,
    author: c.profiles?.display_name ?? "Anônimo",
    authorIsProfessor: c.profiles?.role === "professor",
    authorPoints: c.profiles?.honor_points ?? null,
    body: c.body,
    date: c.created_at,
    score: c.score,
  };
}

function commentsOf(rows: ItemRow["comments"]): Pick<Item, "comments" | "commentCount" | "commentsLoaded"> {
  const first = rows[0] as Partial<CommentRow> & { count?: number } | undefined;
  if (first && "count" in first && first.id === undefined) return { comments: [], commentCount: first.count ?? 0, commentsLoaded: false };
  const full = [...(rows as CommentRow[])].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(toComment);
  return { comments: full, commentCount: full.length, commentsLoaded: true };
}

function toItem(r: ItemRow): Item {
  const base = {
    id: r.id,
    authorId: r.author_id,
    subjectCode: r.subject_code,
    subjectName: r.subjects?.name ?? r.subject_code,
    title: r.title,
    author: r.profiles?.display_name ?? "Anônimo",
    authorIsProfessor: r.profiles?.role === "professor",
    authorPoints: r.profiles?.honor_points ?? null,
    date: r.created_at,
    score: r.score,
    ...commentsOf(r.comments),
  };
  return r.kind === "material"
    ? {
        ...base,
        kind: "material",
        docType: r.doc_type ?? "",
        description: r.body,
        pages: r.pages,
        downloads: r.downloads,
        filePath: r.file_path,
        fileName: r.file_name,
        scanStatus: r.scan_status,
        scanReason: r.scan_reason,
      }
    : { ...base, kind: "post", tag: r.tag ?? "", body: r.body };
}

export type NewItem = {
  kind: Item["kind"];
  subjectCode: string;
  title: string;
  text: string;
  category: string;
  file?: File | null;
  /** Andamento do envio do arquivo (0 a 1). */
  onProgress?: (fraction: number) => void;
  /** Cancela o envio do arquivo (enquanto ele não terminou). */
  signal?: AbortSignal;
};

/**
 * Soma `delta` aos pontos de honra de um autor em todas as publicações e comentários carregados,
 * para o número mudar na hora (o banco recalcula de verdade, regras na 0020).
 */
function bumpPoints(items: Item[], authorId: string, delta: number): Item[] {
  if (!delta) return items;
  const bump = (p: number | null) => (p === null ? p : Math.max(0, p + delta));
  return items.map((i) => ({
    ...i,
    authorPoints: i.authorId === authorId ? bump(i.authorPoints) : i.authorPoints,
    comments: i.comments.map((c) => (c.authorId === authorId ? { ...c, authorPoints: bump(c.authorPoints) } : c)),
  }));
}

/**
 * Depois de publicar ou comentar: os pontos do autor sobem `delta` em tudo que é dele, inclusive no
 * que acabou de chegar. O que volta do insert traz os pontos de antes (o PostgREST lê o perfil antes
 * do gatilho que recalcula), então a base é o menor valor carregado.
 */
function withOwnPoints(items: Item[], authorId: string, delta: number): Item[] {
  const known = items.flatMap((i) => [
    ...(i.authorId === authorId ? [i.authorPoints] : []),
    ...i.comments.filter((c) => c.authorId === authorId).map((c) => c.authorPoints),
  ]).filter((p): p is number => p !== null);
  if (!known.length) return items;
  const next = Math.min(...known) + delta;
  const fix = (p: number | null) => (p === null ? p : Math.max(0, next));
  return items.map((i) => ({
    ...i,
    authorPoints: i.authorId === authorId ? fix(i.authorPoints) : i.authorPoints,
    comments: i.comments.map((c) => (c.authorId === authorId ? { ...c, authorPoints: fix(c.authorPoints) } : c)),
  }));
}

/** Pontos de cada ação (os mesmos de public.honor_rules(), 0020). */
export const HONOR_RULES = { publication: 5, comment: 1, publicationVote: 2, commentVote: 1, confirmedReport: -20 };

/** Resultado das ações: `error` é uma mensagem pronta pra mostrar ao usuário. */
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NEED_LOGIN = "Entre na sua conta para continuar.";
/** Erro de envio cancelado pelo autor (a tela não mostra como falha). */
export const CANCELED = "Envio cancelado.";

/** O PostgREST do Supabase devolve no máximo 1000 linhas por consulta. */
const PAGE = 1000;

/** Teto de segurança: 20 páginas (20 mil disciplinas), bem acima do catálogo da PUC. */
const MAX_PAGES = 20;

/**
 * Todas as disciplinas, em páginas: com o catálogo inteiro da PUC são milhares. As páginas vão
 * de duas em duas, ao mesmo tempo (o catálogo atual cabe em duas).
 */
async function fetchAllSubjects() {
  const supabase = createClient();
  const page = (from: number) => supabase.from("subjects").select("code, name, dept").order("code").range(from, from + PAGE - 1);
  const all: Subject[] = [];
  for (let from = 0; from < PAGE * MAX_PAGES; from += PAGE * 2) {
    const results = await Promise.all([page(from), page(from + PAGE)]);
    for (const { data, error } of results) {
      if (error) return { data: null, error };
      all.push(...(data as Subject[]));
      if (data.length < PAGE) return { data: all, error: null };
    }
  }
  return { data: all, error: null };
}

/**
 * Cópia do catálogo de disciplinas no navegador: da segunda visita em diante o site abre sem
 * esperar o catálogo, que é atualizado em segundo plano. (Muda pouco: vem das migrações.)
 */
const SUBJECTS_CACHE = "puccolab-disciplinas:v1";
function readSubjectsCache(): Subject[] | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SUBJECTS_CACHE) ?? "null");
    return Array.isArray(raw) && raw.length > 0 ? (raw as Subject[]) : null;
  } catch {
    return null;
  }
}
function writeSubjectsCache(list: Subject[]) {
  try {
    localStorage.setItem(SUBJECTS_CACHE, JSON.stringify(list));
  } catch {
    // armazenamento cheio ou bloqueado: na próxima visita o catálogo vem do banco
  }
}

/**
 * Páginas do feed pedidas antes de a lista aparecer (prefetchFeed, ao abrir o site): a lista usa o
 * resultado em vez de pedir de novo. Chave: filtros + posição.
 */
const prefetched = new Map<string, { at: number; result: Promise<Result<{ ids: string[]; done: boolean }>> }>();
const feedKey = (p: FeedParams, offset: number, limit: number) =>
  JSON.stringify([p.kind ?? null, p.subject ?? null, p.ids ?? null, p.query?.trim() ?? "", p.sort, offset, limit]);


/** Ajusta a contagem de publicações de uma disciplina (ao publicar ou apagar). */
function bumpCount(counts: State["counts"], code: string, kind: Item["kind"], delta: number): State["counts"] {
  const c = counts[code] ?? { materials: 0, posts: 0 };
  const key = kind === "material" ? "materials" : "posts";
  return { ...counts, [code]: { ...c, [key]: Math.max(0, c[key] + delta) } };
}

/** DELETE numa rota do servidor; a rota devolve { error } com a mensagem pronta. */
async function apiDelete(url: string, fallback: string): Promise<Result> {
  try {
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error ?? fallback };
  } catch {
    return { ok: false, error: "Sem conexão. Tente de novo." };
  }
}

type State = {
  items: Item[];
  subjects: Subject[];
  savedIds: string[];
  myVotes: Record<string, number>;
  /** Votos do usuário em comentários, por id do comentário. */
  myCommentVotes: Record<string, number>;
  user: Profile | null;
  /** Códigos das disciplinas do usuário ("Minhas disciplinas", tabela user_subjects). */
  mySubjects: string[];
  /** "Matérias já cursadas" (tabela completed_subjects, 0018). */
  completed: CompletedSubject[];
  /** Disciplinas em que a pessoa se inscreveu como interessada (subject_follows, 0028). */
  follows: string[];
  /** Ids dos posts/materiais e dos comentários que o usuário já denunciou. */
  reported: { items: string[]; comments: string[] };
  /** Publicações por disciplina (public.subject_item_counts, 0024), sem baixar as publicações. */
  counts: Record<string, { materials: number; posts: number }>;
  loadError: string | null;
  /** Catálogo e contagens. `reset`: a conta mudou, e as publicações carregadas deixam de valer. */
  load: (reset?: boolean) => Promise<void>;
  /** Começa a buscar a primeira página de uma lista do feed antes de ela aparecer. */
  prefetchFeed: (params: FeedParams) => void;
  /** Uma página do feed: guarda as publicações e devolve os ids, em ordem. */
  fetchPage: (params: FeedParams, offset: number, limit?: number) => Promise<Result<{ ids: string[]; done: boolean }>>;
  /** Busca uma publicação completa (com comentários). */
  fetchItem: (id: string) => Promise<Result>;
  /** Tira da memória publicações que saíram da tela (as abertas e as do usuário ficam). */
  forgetItems: (ids: string[]) => void;
  /** Entra com o perfil (ou a busca dele, que corre junto com o resto) e carrega os dados da conta. */
  setUser: (user: Profile | null | Promise<Profile>, userId?: string) => Promise<void>;
  vote: (id: string, dir: 1 | -1) => Promise<Result>;
  voteComment: (itemId: string, commentId: string, dir: 1 | -1) => Promise<Result>;
  toggleSave: (id: string) => Promise<Result>;
  addItem: (input: NewItem) => Promise<Result<{ id: string }>>;
  addComment: (id: string, body: string) => Promise<Result>;
  addDownload: (id: string) => void;
  checkScan: (id: string) => Promise<void>;
  deleteItem: (id: string) => Promise<Result>;
  deleteComment: (itemId: string, commentId: string) => Promise<Result>;
  report: (target: ReportTarget, reason: ReportReason, details: string) => Promise<Result>;
  markCompleted: (code: string, period: number | null) => Promise<Result>;
  unmarkCompleted: (code: string) => Promise<Result>;
  setCompletedPeriod: (code: string, period: number | null) => Promise<Result>;
  /**
   * Inscrição na disciplina: "cursando" (Minhas disciplinas: provas, entregas, calendário e novas
   * postagens), "interessado" (só novas postagens) ou null (sair). Um modo tira o outro.
   */
  subscribe: (code: string, mode: SubscriptionMode | null) => Promise<Result>;
  /** Fluxograma salvo: põe e tira das cursadas o que foi marcado e desmarcado lá. */
  syncCompleted: (add: CompletedSubject[], remove: string[], update?: { code: string; period: number }[]) => Promise<Result>;
  /** Muda o período do aluno no perfil (o "Estou no" do fluxograma). */
  setMyPeriod: (period: number) => Promise<Result>;
};

export type SubscriptionMode = "cursando" | "interessado";

/** Dados do Supabase. Votos e salvos são carregados só para o usuário logado. */
export const useStore = create<State>()((set, get) => ({
  items: [],
  subjects: [],
  savedIds: [],
  myVotes: {},
  myCommentVotes: {},
  user: null,
  mySubjects: [],
  completed: [],
  follows: [],
  reported: { items: [], comments: [] },
  counts: {},
  loadError: null,

  // Ao abrir o site: só as disciplinas e as contagens. As publicações vêm por página (fetchPage).
  load: async (reset = false) => {
    if (reset) {
      // a sessão mudou (entrar/sair): o que estava carregado pode não valer mais
      prefetched.clear();
      set({ items: get().items.filter((i) => i.commentsLoaded) });
    }
    const cached = get().subjects.length ? null : readSubjectsCache();
    const fresh = Promise.all([fetchAllSubjects(), createClient().rpc("subject_item_counts")]).then(([subjects, counts]) => {
      const rows = (counts.data ?? []) as { subject_code: string; materials: number; posts: number }[];
      if (!counts.error) set({ counts: Object.fromEntries(rows.map((r) => [r.subject_code, { materials: Number(r.materials), posts: Number(r.posts) }])) });
      if (subjects.error) {
        // com a cópia do navegador na tela, segue com ela
        if (!get().subjects.length) set({ loadError: "Não foi possível carregar os dados. Tente recarregar a página." });
        return;
      }
      set({ loadError: null, subjects: subjects.data });
      writeSubjectsCache(subjects.data);
    });
    // Com a cópia do navegador, o site abre na hora; o catálogo novo chega em segundo plano.
    if (cached) {
      set({ subjects: cached });
      return;
    }
    await fresh;
  },

  prefetchFeed: (params) => {
    const key = feedKey(params, 0, FEED_PAGE);
    if (!prefetched.has(key)) prefetched.set(key, { at: Date.now(), result: get().fetchPage(params, 0) });
  },

  fetchPage: async (params, offset, limit = FEED_PAGE) => {
    if (params.ids && params.ids.length === 0) return { ok: true, ids: [], done: true };
    // Já pedida ao abrir o site (há pouco): usa a mesma resposta, uma vez só.
    const key = feedKey(params, offset, limit);
    const early = prefetched.get(key);
    if (early) {
      prefetched.delete(key);
      if (Date.now() - early.at < 30_000) return early.result;
    }
    // % e _ são curingas no ilike: o que a pessoa digitou vale como texto.
    const query = params.query?.trim().replace(/[\\%_]/g, "\\$&") || null;
    const { data, error } = await createClient()
      .rpc("feed_page", {
        p_kind: params.kind ?? null,
        p_subject: params.subject ?? null,
        p_ids: params.ids ?? null,
        p_query: query,
        p_sort: params.sort,
        p_offset: offset,
        p_limit: limit,
      })
      .select(LIST_COLS);
    if (error) return { ok: false, error: "Não foi possível carregar as publicações." };
    const page = (data as unknown as ItemRow[]).map(toItem);
    set((s) => ({ items: mergeItems(s.items, page) }));
    return { ok: true, ids: page.map((i) => i.id), done: page.length < limit };
  },

  fetchItem: async (id) => {
    const { data, error } = await createClient().from("items").select(ITEM_COLS).eq("id", id).maybeSingle();
    if (error) return { ok: false, error: "Não foi possível carregar a publicação." };
    if (!data) return { ok: false, error: "not-found" };
    set((s) => ({ items: mergeItems(s.items, [toItem(data as unknown as ItemRow)]) }));
    return { ok: true };
  },

  forgetItems: (ids) => {
    const drop = new Set(ids);
    const me = get().user?.id;
    set((s) => ({ items: s.items.filter((i) => !drop.has(i.id) || i.commentsLoaded || i.authorId === me) }));
  },

  setUser: async (user, userId) => {
    if (!user) {
      set({ user: null, savedIds: [], myVotes: {}, myCommentVotes: {}, mySubjects: [], completed: [], follows: [], reported: { items: [], comments: [] } });
      return;
    }
    const supabase = createClient();
    const id = userId ?? (user as Profile).id;
    // O perfil e os dados da conta vêm juntos (os pedidos não dependem um do outro).
    const [profile, votes, commentVotes, saved, mine, done, reports, follows] = await Promise.all([
      user,
      supabase.from("votes").select("item_id, value"),
      supabase.from("comment_votes").select("comment_id, value"),
      supabase.from("saved_items").select("item_id"),
      supabase.from("user_subjects").select("subject_code").order("created_at"),
      supabase.from("completed_subjects").select("subject_code, period").order("created_at"),
      // Só as do próprio usuário (um admin enxerga todas pelo RLS).
      supabase.from("reports").select("target_type, item_id, comment_id").eq("reporter_id", id),
      supabase.from("subject_follows").select("subject_code").order("created_at"),
    ]);
    const myReports = reports.data ?? [];
    set({
      user: profile,
      reported: {
        items: myReports.filter((r) => r.target_type === "item" && r.item_id).map((r) => r.item_id as string),
        comments: myReports.filter((r) => r.target_type === "comment" && r.comment_id).map((r) => r.comment_id as string),
      },
      myVotes: Object.fromEntries((votes.data ?? []).map((v) => [v.item_id, v.value])),
      myCommentVotes: Object.fromEntries((commentVotes.data ?? []).map((v) => [v.comment_id, v.value])),
      savedIds: (saved.data ?? []).map((s) => s.item_id),
      mySubjects: (mine.data ?? []).map((s) => s.subject_code),
      completed: (done.data ?? []).map((s) => ({ code: s.subject_code, period: s.period })),
      follows: (follows.data ?? []).map((s) => s.subject_code),
    });
  },

  vote: async (id, dir) => {
    const { user, myVotes } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const current = myVotes[id] ?? 0;
    const next = current === dir ? 0 : dir;
    const author = get().items.find((i) => i.id === id)?.authorId;
    const applyDelta = (delta: number, value: number) =>
      set((s) => {
        const items = s.items.map((i) => (i.id === id ? { ...i, score: i.score + delta } : i));
        // Voto no próprio post não dá ponto.
        const points = author && author !== user.id ? delta * HONOR_RULES.publicationVote : 0;
        return { myVotes: { ...s.myVotes, [id]: value }, items: author ? bumpPoints(items, author, points) : items };
      });

    applyDelta(next - current, next); // otimista; o score real é recalculado por trigger no banco
    const votes = createClient().from("votes");
    const { error } = next
      ? await votes.upsert({ user_id: user.id, item_id: id, value: next })
      : await votes.delete().eq("item_id", id);
    if (error) {
      applyDelta(current - next, current);
      return { ok: false, error: "Não foi possível registrar o voto." };
    }
    return { ok: true };
  },

  voteComment: async (itemId, commentId, dir) => {
    const { user, myCommentVotes } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const current = myCommentVotes[commentId] ?? 0;
    const next = current === dir ? 0 : dir;
    const author = get().items.find((i) => i.id === itemId)?.comments.find((c) => c.id === commentId)?.authorId;
    const applyDelta = (delta: number, value: number) =>
      set((s) => {
        const items = s.items.map((i) =>
          i.id === itemId
            ? { ...i, comments: i.comments.map((c) => (c.id === commentId ? { ...c, score: c.score + delta } : c)) }
            : i,
        );
        const points = author && author !== user.id ? delta * HONOR_RULES.commentVote : 0;
        return {
          myCommentVotes: { ...s.myCommentVotes, [commentId]: value },
          items: author ? bumpPoints(items, author, points) : items,
        };
      });

    applyDelta(next - current, next); // otimista; o score real é recalculado por trigger no banco (0008)
    const votes = createClient().from("comment_votes");
    const { error } = next
      ? await votes.upsert({ user_id: user.id, comment_id: commentId, value: next })
      : await votes.delete().eq("user_id", user.id).eq("comment_id", commentId);
    if (error) {
      applyDelta(current - next, current);
      return { ok: false, error: "Não foi possível registrar o voto." };
    }
    return { ok: true };
  },

  toggleSave: async (id) => {
    const { user, savedIds } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const wasSaved = savedIds.includes(id);
    const flip = () =>
      set((s) => ({ savedIds: s.savedIds.includes(id) ? s.savedIds.filter((x) => x !== id) : [...s.savedIds, id] }));

    flip();
    const saved = createClient().from("saved_items");
    const { error } = wasSaved
      ? await saved.delete().eq("item_id", id)
      : await saved.insert({ user_id: user.id, item_id: id });
    if (error) {
      flip();
      return { ok: false, error: "Não foi possível salvar." };
    }
    return { ok: true };
  },

  addItem: async ({ kind, subjectCode, title, text, category, file, onProgress, signal }) => {
    const { user } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const supabase = createClient();

    if (kind === "material" && !file) return { ok: false, error: "Anexe o arquivo do material." };
    let filePath: string | null = null;
    if (kind === "material" && file) {
      const contentType = fileType(file.name);
      const rejection = fileRejection(file.name);
      if (rejection || !contentType) return { ok: false, error: rejection ?? "Tipo de arquivo não aceito." };
      // Sem acentos (o NFD separa a letra do acento, e o acento é removido) e sem caracteres especiais.
      const safeName = file.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80);
      filePath = `${user.id}/${Date.now()}-${safeName}`;
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session) return { ok: false, error: NEED_LOGIN };
      const up = await uploadWithProgress({ bucket: MATERIALS_BUCKET, path: filePath, file, contentType, token: auth.session.access_token, onProgress, signal });
      if (!up.ok) return { ok: false, error: up.aborted ? CANCELED : "Falha ao enviar o arquivo. Tente de novo." };
    }
    // Cancelado no instante em que o envio terminou: não publica (o arquivo fica sem item, inacessível).
    if (signal?.aborted) return { ok: false, error: CANCELED };

    const { data, error } = await supabase
      .from("items")
      .insert({
        kind,
        subject_code: subjectCode,
        title,
        body: text,
        doc_type: kind === "material" ? category : null,
        tag: kind === "post" ? category : null,
        file_path: filePath,
        file_name: filePath ? file!.name : null,
      })
      .select(ITEM_COLS)
      .single();
    if (error) {
      // O arquivo enviado fica órfão na pasta do autor: o usuário não pode mais apagar arquivos
      // (migração 0007). Sem item apontando para ele, ninguém consegue baixá-lo; o bucket é privado.
      return { ok: false, error: "Não foi possível publicar. Confira os campos e tente de novo." };
    }
    const item = toItem(data as unknown as ItemRow);
    // Post conta pontos na hora; material, só quando o antivírus aprova (checkScan).
    set((s) => ({
      items: kind === "post" ? withOwnPoints([item, ...s.items], user.id, HONOR_RULES.publication) : [item, ...s.items],
      counts: bumpCount(s.counts, item.subjectCode, item.kind, 1),
    }));
    // Começa a verificação já; a página do material continua acompanhando até sair o resultado.
    if (item.kind === "material") void get().checkScan(item.id);
    return { ok: true, id: item.id };
  },

  addComment: async (id, body) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const { data, error } = await createClient()
      .from("comments")
      .insert({ item_id: id, body })
      .select(COMMENT_COLS)
      .single();
    if (error) return { ok: false, error: "Não foi possível publicar o comentário." };
    const comment = toComment(data as unknown as CommentRow);
    set((s) => ({
      items: withOwnPoints(
        s.items.map((i) => (i.id === id ? { ...i, comments: [...i.comments, comment], commentCount: i.commentCount + 1 } : i)),
        comment.authorId,
        HONOR_RULES.comment,
      ),
    }));
    return { ok: true };
  },

  // O download real (e a contagem no banco) é feito por /api/download/<id>; aqui só atualiza a tela.
  addDownload: (id) => {
    set((s) => ({
      items: s.items.map((i) => (i.id === id && i.kind === "material" ? { ...i, downloads: i.downloads + 1 } : i)),
    }));
  },

  checkScan: async (id) => {
    try {
      const res = await fetch(`/api/scan/${id}`, { method: "POST" });
      if (!res.ok) return;
      const { status, reason } = (await res.json()) as { status: ScanStatus; reason: string | null };
      set((s) => {
        const before = s.items.find((i) => i.id === id);
        const items = s.items.map((i) =>
          i.id === id && i.kind === "material" ? { ...i, scanStatus: status, scanReason: reason } : i,
        );
        const approved = before?.kind === "material" && before.scanStatus !== "clean" && status === "clean";
        return { items: approved ? withOwnPoints(items, before.authorId, HONOR_RULES.publication) : items };
      });
    } catch {
      // Sem rede: a página tenta de novo no próximo ciclo.
    }
  },

  deleteItem: async (id) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const res = await apiDelete(`/api/items/${id}`, "Não foi possível apagar a publicação.");
    if (!res.ok) return res;
    set((s) => {
      const myVotes = { ...s.myVotes };
      delete myVotes[id];
      const gone = s.items.find((i) => i.id === id);
      return {
        items: s.items.filter((i) => i.id !== id),
        counts: gone ? bumpCount(s.counts, gone.subjectCode, gone.kind, -1) : s.counts,
        savedIds: s.savedIds.filter((x) => x !== id),
        myVotes,
      };
    });
    return { ok: true };
  },

  deleteComment: async (itemId, commentId) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const res = await apiDelete(`/api/comments/${commentId}`, "Não foi possível apagar o comentário.");
    if (!res.ok) return res;
    set((s) => {
      const myCommentVotes = { ...s.myCommentVotes };
      delete myCommentVotes[commentId];
      return {
        myCommentVotes,
        items: s.items.map((i) =>
          i.id === itemId ? { ...i, comments: i.comments.filter((c) => c.id !== commentId), commentCount: Math.max(0, i.commentCount - 1) } : i,
        ),
      };
    });
    return { ok: true };
  },

  report: async (target, reason, details) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const { error } = await createClient()
      .from("reports")
      .insert({
        target_type: target.type,
        item_id: target.type === "item" ? target.id : null,
        comment_id: target.type === "comment" ? target.id : null,
        reason,
        details: details.trim() || null,
      });
    // 23505 = já existe denúncia desta pessoa para este conteúdo: trata como feita.
    if (error && error.code !== "23505") {
      if (/próprio conteúdo/.test(error.message)) return { ok: false, error: "Você não pode denunciar o próprio conteúdo." };
      if (/não encontrado/.test(error.message)) return { ok: false, error: "Este conteúdo não existe mais." };
      return { ok: false, error: "Não foi possível enviar a denúncia. Tente de novo." };
    }
    const key = target.type === "item" ? "items" : "comments";
    set((s) => ({
      reported: s.reported[key].includes(target.id) ? s.reported : { ...s.reported, [key]: [...s.reported[key], target.id] },
    }));
    return { ok: true };
  },



  markCompleted: async (code, period) => {
    const { user, completed, mySubjects } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    if (completed.some((c) => c.code === code)) return get().setCompletedPeriod(code, period);
    const before = { completed, mySubjects };
    // No banco, um trigger tira a disciplina de "Minhas disciplinas" (0018); aqui, o mesmo na hora.
    set({ completed: [...completed, { code, period }], mySubjects: mySubjects.filter((c) => c !== code) });
    const { error } = await createClient().from("completed_subjects").insert({ user_id: user.id, subject_code: code, period });
    if (error && error.code !== "23505") {
      set(before);
      return { ok: false, error: completedError(error.message, "Não foi possível marcar a matéria como cursada.") };
    }
    return { ok: true };
  },

  unmarkCompleted: async (code) => {
    const { user, completed } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    set({ completed: completed.filter((c) => c.code !== code) });
    const { error } = await createClient().from("completed_subjects").delete().eq("subject_code", code);
    if (error) {
      set({ completed });
      return { ok: false, error: "Não foi possível tirar a matéria das cursadas." };
    }
    return { ok: true };
  },

  setCompletedPeriod: async (code, period) => {
    const { user, completed } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    set({ completed: completed.map((c) => (c.code === code ? { ...c, period } : c)) });
    const { error } = await createClient().from("completed_subjects").update({ period }).eq("subject_code", code);
    if (error) {
      set({ completed });
      return { ok: false, error: completedError(error.message, "Não foi possível mudar o período.") };
    }
    return { ok: true };
  },

  subscribe: async (code, mode) => {
    const { user, mySubjects, follows } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    if (mode === "cursando" && user.role === "professor") return { ok: false, error: "Professor se inscreve só como interessado." };
    const before = { mySubjects, follows };
    // Na hora, como o banco faz (0028): um modo tira o outro.
    set({
      mySubjects: mode === "cursando" ? [...mySubjects.filter((c) => c !== code), code] : mySubjects.filter((c) => c !== code),
      follows: mode === "interessado" ? [...follows.filter((c) => c !== code), code] : follows.filter((c) => c !== code),
    });
    const supabase = createClient();
    const { error } =
      mode === "cursando"
        ? await supabase.from("user_subjects").insert({ user_id: user.id, subject_code: code })
        : mode === "interessado"
          ? await supabase.from("subject_follows").insert({ user_id: user.id, subject_code: code })
          : // Sair: apaga só de onde a pessoa está inscrita (um modo de cada vez).
            await Promise.all([
              mySubjects.includes(code) ? supabase.from("user_subjects").delete().eq("subject_code", code) : null,
              follows.includes(code) ? supabase.from("subject_follows").delete().eq("subject_code", code) : null,
            ]).then((rs) => ({ error: rs.find((r) => r?.error)?.error ?? null }));
    if (error && error.code !== "23505") {
      set(before);
      return { ok: false, error: /limite/i.test(error.message) ? "Você chegou ao limite de inscrições." : "Não foi possível mudar a inscrição." };
    }
    return { ok: true };
  },

  syncCompleted: async (add, remove, update = []) => {
    const { user, completed, mySubjects } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    if (!add.length && !remove.length && !update.length) return { ok: true };
    const supabase = createClient();
    const results = await Promise.all([
      add.length
        ? supabase.from("completed_subjects").upsert(
            add.map((c) => ({ user_id: user.id, subject_code: c.code, period: c.period })),
            { onConflict: "user_id,subject_code", ignoreDuplicates: true },
          )
        : null,
      remove.length ? supabase.from("completed_subjects").delete().in("subject_code", remove) : null,
      ...update.map((u) => supabase.from("completed_subjects").update({ period: u.period }).eq("subject_code", u.code)),
    ]);
    const error = results.find((r) => r?.error)?.error;
    if (error) return { ok: false, error: completedError(error.message, "Não foi possível atualizar as matérias cursadas.") };
    const gone = new Set(remove);
    const added = add.filter((a) => !completed.some((c) => c.code === a.code));
    const moved = new Map(update.map((u) => [u.code, u.period]));
    set({
      completed: [...completed.filter((c) => !gone.has(c.code)).map((c) => (moved.has(c.code) ? { ...c, period: moved.get(c.code)! } : c)), ...added],
      // cursada sai de "Minhas disciplinas" (trigger da 0018)
      mySubjects: mySubjects.filter((c) => !added.some((a) => a.code === c)),
    });
    return { ok: true };
  },

  setMyPeriod: async (period) => {
    const { user } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    if (user.role !== "aluno" || user.period === period) return { ok: true };
    const { error } = await createClient().from("profiles").update({ period }).eq("id", user.id);
    if (error) return { ok: false, error: "Não foi possível atualizar o seu período." };
    set({ user: { ...user, period } });
    return { ok: true };
  },
}));

/** Mensagem dos erros das "já cursadas" (limite da 0018, período da 0028). */
function completedError(message: string, fallback: string) {
  if (/limite/i.test(message)) return "Você já tem o máximo de 100 matérias cursadas.";
  if (/período depois do atual/i.test(message)) return "O período não pode ser depois do período em que você está.";
  return fallback;
}

export function useAllSubjects(): Subject[] {
  return useStore((s) => s.subjects);
}
