"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import { fileRejection, fileType, MATERIALS_BUCKET } from "@/lib/files";
import type { Comment, Item, Profile, ScanStatus, Subject } from "@/lib/types";
import type { ReportReason, ReportTarget } from "@/lib/reports";
import { blockedMessage, type AccountAction, type AccountStatus } from "@/lib/account";

type CommentRow = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  score: number;
  removed_at: string | null;
  removal_reasons: string[] | null;
  removal_note: string | null;
  profiles: { display_name: string | null; role: string | null } | null;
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
  is_test: boolean;
  suspended_at: string | null;
  suspension_reason: string | null;
  removed_at: string | null;
  removal_reasons: string[] | null;
  removal_note: string | null;
  subjects: { name: string } | null;
  profiles: { display_name: string | null; role: string | null } | null;
  comments: CommentRow[];
};

// O "!fk" escolhe a relação: items também chega em profiles via votes e saved_items,
// e sem a dica o PostgREST responde 300 (relação ambígua).
const COMMENT_COLS = "id, author_id, body, created_at, score, removed_at, removal_reasons, removal_note, profiles!comments_author_id_fkey(display_name, role)";
const ITEM_COLS = `id, kind, subject_code, title, body, author_id, doc_type, tag, pages, downloads, score,
  created_at, file_path, file_name, scan_status, scan_reason, is_test, suspended_at, suspension_reason, removed_at, removal_reasons, removal_note, subjects(name), profiles!items_author_id_fkey(display_name, role), comments(${COMMENT_COLS})`;

function toComment(c: CommentRow): Comment {
  return {
    id: c.id,
    authorId: c.author_id,
    author: c.profiles?.display_name ?? "Anônimo",
    authorIsProfessor: c.profiles?.role === "professor",
    body: c.body,
    date: c.created_at,
    score: c.score,
    removed: toRemoval(c),
  };
}

function toRemoval(r: { removed_at: string | null; removal_reasons: string[] | null; removal_note: string | null }) {
  return r.removed_at ? { at: r.removed_at, reasons: r.removal_reasons ?? [], note: r.removal_note } : null;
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
    date: r.created_at,
    score: r.score,
    comments: [...r.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(toComment),
    isTest: r.is_test,
    suspended: r.suspended_at ? { at: r.suspended_at, reason: r.suspension_reason } : null,
    removed: toRemoval(r),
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
  /** Publicação de teste (só admins): visível só para admins. */
  isTest?: boolean;
};

/** Resultado das ações: `error` é uma mensagem pronta pra mostrar ao usuário. */
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NEED_LOGIN = "Entre na sua conta para continuar.";

/** DELETE numa rota do servidor; a rota devolve { error } com a mensagem pronta. */
async function apiDelete(url: string, fallback: string, reason?: string): Promise<Result> {
  try {
    const res = await fetch(url, {
      method: "DELETE",
      ...(reason ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }) } : {}),
    });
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
  /** Ids dos posts/materiais e dos comentários que o usuário já denunciou. */
  reported: { items: string[]; comments: string[] };
  /** Punição valendo na conta (suspensão ou banimento), ou null. */
  account: AccountStatus | null;
  loadError: string | null;
  load: () => Promise<void>;
  setUser: (user: Profile | null) => Promise<void>;
  /** Relê a situação da conta (depois de um aviso da moderação, ou quando a suspensão acaba). */
  refreshAccount: () => Promise<void>;
  /** Mensagem se a conta não pode fazer isso agora, ou null. */
  blocked: (action: AccountAction) => string | null;
  vote: (id: string, dir: 1 | -1) => Promise<Result>;
  voteComment: (itemId: string, commentId: string, dir: 1 | -1) => Promise<Result>;
  toggleSave: (id: string) => Promise<Result>;
  addItem: (input: NewItem) => Promise<Result<{ id: string }>>;
  addComment: (id: string, body: string) => Promise<Result>;
  addDownload: (id: string) => void;
  checkScan: (id: string) => Promise<void>;
  /** `reason`: motivo da moderação, quando um admin apaga o conteúdo de outra pessoa. */
  deleteItem: (id: string, reason?: string) => Promise<Result>;
  deleteComment: (itemId: string, commentId: string, reason?: string) => Promise<Result>;
  report: (target: ReportTarget, reason: ReportReason, details: string) => Promise<Result>;
  ensureSubject: (code: string, name: string) => Promise<Result>;
};

/** Dados do Supabase. Votos e salvos são carregados só para o usuário logado. */
export const useStore = create<State>()((set, get) => ({
  items: [],
  subjects: [],
  savedIds: [],
  myVotes: {},
  myCommentVotes: {},
  user: null,
  mySubjects: [],
  reported: { items: [], comments: [] },
  account: null,
  loadError: null,

  load: async () => {
    const supabase = createClient();
    const [subjects, items] = await Promise.all([
      supabase.from("subjects").select("code, name, dept").order("code"),
      supabase.from("items").select(ITEM_COLS).order("created_at", { ascending: false }),
    ]);
    if (subjects.error || items.error) {
      set({ loadError: "Não foi possível carregar os dados. Tente recarregar a página." });
      return;
    }
    set({
      loadError: null,
      subjects: subjects.data as Subject[],
      items: (items.data as unknown as ItemRow[]).map(toItem),
    });
  },

  setUser: async (user) => {
    if (!user) {
      set({ user: null, account: null, savedIds: [], myVotes: {}, myCommentVotes: {}, mySubjects: [], reported: { items: [], comments: [] } });
      return;
    }
    const supabase = createClient();
    const [votes, commentVotes, saved, mine, reports, account] = await Promise.all([
      supabase.from("votes").select("item_id, value"),
      supabase.from("comment_votes").select("comment_id, value"),
      supabase.from("saved_items").select("item_id"),
      supabase.from("user_subjects").select("subject_code").order("created_at"),
      // Só as do próprio usuário (um admin enxerga todas pelo RLS).
      supabase.from("reports").select("target_type, item_id, comment_id").eq("reporter_id", user.id),
      supabase.rpc("my_account_status"),
    ]);
    const myReports = reports.data ?? [];
    set({
      user,
      account: (account.data as AccountStatus | null) ?? null,
      reported: {
        items: myReports.filter((r) => r.target_type === "item" && r.item_id).map((r) => r.item_id as string),
        comments: myReports.filter((r) => r.target_type === "comment" && r.comment_id).map((r) => r.comment_id as string),
      },
      myVotes: Object.fromEntries((votes.data ?? []).map((v) => [v.item_id, v.value])),
      myCommentVotes: Object.fromEntries((commentVotes.data ?? []).map((v) => [v.comment_id, v.value])),
      savedIds: (saved.data ?? []).map((s) => s.item_id),
      mySubjects: (mine.data ?? []).map((s) => s.subject_code),
    });
  },

  refreshAccount: async () => {
    if (!get().user) return;
    const { data, error } = await createClient().rpc("my_account_status");
    if (!error) set({ account: (data as AccountStatus | null) ?? null });
  },

  blocked: (action) => blockedMessage(get().account, action),

  vote: async (id, dir) => {
    const { user, myVotes } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const denied = get().blocked("vote");
    if (denied) return { ok: false, error: denied };
    const current = myVotes[id] ?? 0;
    const next = current === dir ? 0 : dir;
    const applyDelta = (delta: number, value: number) =>
      set((s) => ({
        myVotes: { ...s.myVotes, [id]: value },
        items: s.items.map((i) => (i.id === id ? { ...i, score: i.score + delta } : i)),
      }));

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
    const denied = get().blocked("vote");
    if (denied) return { ok: false, error: denied };
    const current = myCommentVotes[commentId] ?? 0;
    const next = current === dir ? 0 : dir;
    const applyDelta = (delta: number, value: number) =>
      set((s) => ({
        myCommentVotes: { ...s.myCommentVotes, [commentId]: value },
        items: s.items.map((i) =>
          i.id === itemId
            ? { ...i, comments: i.comments.map((c) => (c.id === commentId ? { ...c, score: c.score + delta } : c)) }
            : i,
        ),
      }));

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

  addItem: async ({ kind, subjectCode, title, text, category, file, isTest = false }) => {
    const { user } = get();
    if (!user) return { ok: false, error: NEED_LOGIN };
    const denied = get().blocked("publish");
    if (denied) return { ok: false, error: denied };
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
      const up = await supabase.storage.from(MATERIALS_BUCKET).upload(filePath, file, { contentType });
      if (up.error) return { ok: false, error: "Falha ao enviar o arquivo. Tente de novo." };
    }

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
        is_test: isTest,
      })
      .select(ITEM_COLS)
      .single();
    if (error) {
      // O arquivo enviado fica órfão na pasta do autor: o usuário não pode mais apagar arquivos
      // (migração 0007). Sem item apontando para ele, ninguém consegue baixá-lo; o bucket é privado.
      return { ok: false, error: "Não foi possível publicar. Confira os campos e tente de novo." };
    }
    const item = toItem(data as unknown as ItemRow);
    set((s) => ({ items: [item, ...s.items] }));
    // Começa a verificação já; a página do material continua acompanhando até sair o resultado.
    if (item.kind === "material") void get().checkScan(item.id);
    return { ok: true, id: item.id };
  },

  addComment: async (id, body) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const denied = get().blocked("comment");
    if (denied) return { ok: false, error: denied };
    const { data, error } = await createClient()
      .from("comments")
      .insert({ item_id: id, body })
      .select(COMMENT_COLS)
      .single();
    if (error) return { ok: false, error: "Não foi possível publicar o comentário." };
    const comment = toComment(data as unknown as CommentRow);
    set((s) => ({
      items: s.items.map((i) => (i.id === id ? { ...i, comments: [...i.comments, comment] } : i)),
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
      set((s) => ({
        items: s.items.map((i) =>
          i.id === id && i.kind === "material" ? { ...i, scanStatus: status, scanReason: reason } : i,
        ),
      }));
    } catch {
      // Sem rede: a página tenta de novo no próximo ciclo.
    }
  },

  deleteItem: async (id, reason) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const res = await apiDelete(`/api/items/${id}`, "Não foi possível apagar a publicação.", reason);
    if (!res.ok) return res;
    set((s) => {
      const myVotes = { ...s.myVotes };
      delete myVotes[id];
      return {
        items: s.items.filter((i) => i.id !== id),
        savedIds: s.savedIds.filter((x) => x !== id),
        myVotes,
      };
    });
    return { ok: true };
  },

  deleteComment: async (itemId, commentId, reason) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const res = await apiDelete(`/api/comments/${commentId}`, "Não foi possível apagar o comentário.", reason);
    if (!res.ok) return res;
    set((s) => {
      const myCommentVotes = { ...s.myCommentVotes };
      delete myCommentVotes[commentId];
      return {
        myCommentVotes,
        items: s.items.map((i) => (i.id === itemId ? { ...i, comments: i.comments.filter((c) => c.id !== commentId) } : i)),
      };
    });
    return { ok: true };
  },

  report: async (target, reason, details) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const denied = get().blocked("report");
    if (denied) return { ok: false, error: denied };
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
      if (/já foi analisado/.test(error.message)) return { ok: false, error: "Este motivo já foi analisado pela moderação para este conteúdo." };
      return { ok: false, error: "Não foi possível enviar a denúncia. Tente de novo." };
    }
    const key = target.type === "item" ? "items" : "comments";
    set((s) => ({
      reported: s.reported[key].includes(target.id) ? s.reported : { ...s.reported, [key]: [...s.reported[key], target.id] },
    }));
    return { ok: true };
  },

  ensureSubject: async (code, name) => {
    if (!get().user) return { ok: false, error: NEED_LOGIN };
    const denied = get().blocked("publish");
    if (denied) return { ok: false, error: denied };
    if (get().subjects.some((s) => s.code === code)) return { ok: true };
    const { error } = await createClient().from("subjects").insert({ code, name });
    // 23505 = já existe (alguém criou enquanto o formulário estava aberto): segue normalmente.
    if (error && error.code !== "23505") {
      return { ok: false, error: "Código de matéria inválido. Use o formato ABC1234." };
    }
    set((s) => ({
      subjects: s.subjects.some((x) => x.code === code)
        ? s.subjects
        : [...s.subjects, { code, name, dept: "Outras" }].sort((a, b) => a.code.localeCompare(b.code)),
    }));
    return { ok: true };
  },
}));

export function useAllSubjects(): Subject[] {
  return useStore((s) => s.subjects);
}
