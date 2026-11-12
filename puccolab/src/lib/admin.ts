"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * Chamadas do painel de admin. Todas vão para funções do banco (migração 0018) que conferem
 * is_admin() antes de qualquer coisa: quem não é admin recebe erro, mesmo chamando direto.
 */

export type Overview = {
  users: number;
  admins: number;
  posts: number;
  materials: number;
  comments: number;
  /** Casos abertos ou em análise. */
  open_reports: number;
  cases_open: number;
  cases_reviewing: number;
  blocked: number;
  scanning: number;
  suspended: number;
  removed: number;
  test_items: number;
};

/** Situação de uma denúncia (cada uma segue o veredito do motivo dela no caso). */
export type ReportStatus = "pending" | "resolved" | "dismissed" | "moot";

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  pending: "Pendente",
  resolved: "Confirmada",
  dismissed: "Improcedente",
  moot: "Sem decisão",
};

/** Veredito de um motivo dentro do caso. */
export type Verdict = "pending" | "absolved" | "confirmed" | "moot";

export const VERDICT_LABEL: Record<Verdict, string> = {
  pending: "Pendente",
  absolved: "Absolvido",
  confirmed: "Confirmado",
  moot: "Sem decisão",
};

export type CaseStatus = "open" | "reviewing" | "closed";
export type CaseFilter = "active" | "open" | "reviewing" | "closed" | "all";

/** Um caso de moderação: um post/material ou comentário denunciado, com as denúncias por motivo. */
export type ModerationCase = {
  id: string;
  target_type: "item" | "comment";
  item_id: string | null;
  comment_id: string | null;
  item_kind: "post" | "material" | null;
  title: string | null;
  body: string | null;
  author_id: string | null;
  author_name: string | null;
  status: CaseStatus;
  outcome: "absolved" | "punished" | null;
  assigned_to: string | null;
  assigned_name: string | null;
  assigned_at: string | null;
  reasons: { reason: string; verdict: Verdict; count: number }[];
  total_reports: number;
  pending_reports: number;
  last_reported_at: string | null;
  target_exists: boolean;
  item_suspended: boolean;
  target_removed: boolean;
  item_is_test: boolean;
  created_at: string;
  closed_at: string | null;
};

export type ReportDetail = {
  id: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  created_at: string;
  reporter: { display_name: string | null } | null;
};

/** Uma ação no histórico de moderação. */
export type LogEntry = {
  id: string;
  action: string;
  target_type: "item" | "comment" | null;
  item_id: string | null;
  comment_id: string | null;
  target_title: string | null;
  reasons: string[] | null;
  note: string | null;
  created_at: string;
  admin: { display_name: string | null } | null;
  target_user: { display_name: string | null } | null;
};

export const LOG_ACTION_LABEL: Record<string, string> = {
  assign: "assumiu a análise",
  release: "largou a análise",
  absolve: "absolveu",
  punish: "aplicou punição (removeu)",
  suspend: "suspendeu",
  unsuspend: "reativou",
  restore: "restaurou",
  delete: "apagou de vez",
};

export type ModerationItem = {
  id: string;
  kind: "post" | "material";
  title: string;
  subject_code: string;
  author_name: string | null;
  scan_status: "pending" | "clean" | "blocked";
  scan_reason: string | null;
  suspended_at: string | null;
  suspension_reason: string | null;
  suspended_by_name: string | null;
  is_test: boolean;
  created_at: string;
  removed_at: string | null;
  removal_reasons: string[] | null;
  removal_note: string | null;
  removed_by_name: string | null;
};

export type UserHit = { id: string; display_name: string | null; email: string; role: string | null; course: string | null };

/** Para quem vai a notificação geral. */
export type Audience = "all" | "admins" | "roles" | "courses" | "subjects" | "users";

type Res<T> = { ok: true; data: T } | { ok: false; error: string };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<Res<T>> {
  const { data, error } = await createClient().rpc(fn, args);
  if (error) return { ok: false, error: error.message || "Não foi possível concluir a ação." };
  return { ok: true, data: data as T };
}

export const adminApi = {
  overview: () => rpc<Overview>("admin_overview"),
  caseQueue: (filter: CaseFilter) => rpc<ModerationCase[]>("admin_case_queue", { p_filter: filter }),
  assignCase: (caseId: string, force = false) => rpc<null>("admin_case_assign", { p_case: caseId, p_force: force }),
  releaseCase: (caseId: string) => rpc<null>("admin_case_release", { p_case: caseId }),
  absolve: (caseId: string, reasons: string[], note: string) =>
    rpc<null>("admin_case_absolve", { p_case: caseId, p_reasons: reasons, p_note: note }),
  punish: (caseId: string, reasons: string[], note: string) =>
    rpc<null>("admin_case_punish", { p_case: caseId, p_reasons: reasons, p_note: note }),
  restore: (type: "item" | "comment", id: string, note = "") =>
    rpc<null>("admin_restore_content", { p_target_type: type, p_id: id, p_note: note }),
  moderationItems: () => rpc<ModerationItem[]>("admin_moderation_items"),
  suspend: (itemId: string, reason: string) => rpc<null>("admin_suspend_item", { p_item: itemId, p_reason: reason }),
  unsuspend: (itemId: string) => rpc<null>("admin_unsuspend_item", { p_item: itemId }),
  searchUsers: (query: string) => rpc<UserHit[]>("admin_search_users", { p_query: query }),
  broadcastPreview: (audience: Audience, values: string[]) =>
    rpc<number>("admin_broadcast_preview", { p_audience: audience, p_values: values }),
  broadcast: (title: string, body: string, audience: Audience, values: string[], test = false) =>
    rpc<number>("admin_broadcast", { p_title: title, p_body: body, p_audience: audience, p_values: values, p_test: test }),

  /** Denúncias de um caso, com quem denunciou (o RLS libera todas para admins). */
  async caseReports(caseId: string): Promise<Res<ReportDetail[]>> {
    const { data, error } = await createClient()
      .from("reports")
      .select("id, reason, details, status, created_at, reporter:profiles!reports_reporter_id_fkey(display_name)")
      .eq("case_id", caseId)
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: "Não foi possível carregar as denúncias." };
    return { ok: true, data: data as unknown as ReportDetail[] };
  },

  /** Histórico de moderação (mais recente primeiro). */
  async log(limit = 100): Promise<Res<LogEntry[]>> {
    const { data, error } = await createClient()
      .from("moderation_log")
      .select(
        "id, action, target_type, item_id, comment_id, target_title, reasons, note, created_at, admin:profiles!moderation_log_admin_id_fkey(display_name), target_user:profiles!moderation_log_target_user_id_fkey(display_name)",
      )
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { ok: false, error: "Não foi possível carregar o histórico." };
    return { ok: true, data: data as unknown as LogEntry[] };
  },

  /** Apaga uma publicação ou comentário pela moderação (o autor recebe um aviso com o motivo). */
  async deleteContent(type: "item" | "comment", id: string, reason: string): Promise<Res<null>> {
    try {
      const res = await fetch(`/api/${type === "item" ? "items" : "comments"}/${id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (res.ok) return { ok: true, data: null };
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: body?.error ?? "Não foi possível apagar." };
    } catch {
      return { ok: false, error: "Sem conexão. Tente de novo." };
    }
  },

  /** Apaga todas as publicações de teste (e os arquivos delas) e as notificações de teste. */
  async clearTestData(): Promise<Res<{ items: number; notifications: number }>> {
    try {
      const res = await fetch("/api/admin/test-data", { method: "DELETE" });
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, error: body?.error ?? "Não foi possível limpar os dados de teste." };
      return { ok: true, data: body };
    } catch {
      return { ok: false, error: "Sem conexão. Tente de novo." };
    }
  },
};
