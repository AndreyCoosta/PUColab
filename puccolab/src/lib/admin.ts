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
  open_reports: number;
  blocked: number;
  scanning: number;
  suspended: number;
  test_items: number;
};

export type ReportStatus = "pending" | "reviewing" | "resolved" | "dismissed";

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  pending: "Pendente",
  reviewing: "Em análise",
  resolved: "Resolvida",
  dismissed: "Descartada",
};

/** Um conteúdo denunciado, com as denúncias agrupadas. */
export type ReportGroup = {
  key: string;
  target_type: "item" | "comment";
  item_id: string | null;
  comment_id: string | null;
  item_kind: "post" | "material" | null;
  title: string | null;
  body: string | null;
  author_name: string | null;
  total: number;
  open_count: number;
  reasons: string[];
  last_reported_at: string;
  report_ids: string[];
  target_exists: boolean;
  item_suspended: boolean;
  item_is_test: boolean;
};

export type ReportDetail = {
  id: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  created_at: string;
  reporter: { display_name: string | null } | null;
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
  reportQueue: (filter: "open" | "closed" | "all") => rpc<ReportGroup[]>("admin_report_queue", { p_filter: filter }),
  setReportStatus: (ids: string[], status: ReportStatus) =>
    rpc<number>("admin_set_report_status", { p_report_ids: ids, p_status: status }),
  moderationItems: () => rpc<ModerationItem[]>("admin_moderation_items"),
  suspend: (itemId: string, reason: string) => rpc<null>("admin_suspend_item", { p_item: itemId, p_reason: reason }),
  unsuspend: (itemId: string) => rpc<null>("admin_unsuspend_item", { p_item: itemId }),
  searchUsers: (query: string) => rpc<UserHit[]>("admin_search_users", { p_query: query }),
  broadcastPreview: (audience: Audience, values: string[]) =>
    rpc<number>("admin_broadcast_preview", { p_audience: audience, p_values: values }),
  broadcast: (title: string, body: string, audience: Audience, values: string[], test = false) =>
    rpc<number>("admin_broadcast", { p_title: title, p_body: body, p_audience: audience, p_values: values, p_test: test }),

  /** Denúncias de um grupo, com quem denunciou (o RLS libera todas para admins). */
  async reportDetails(ids: string[]): Promise<Res<ReportDetail[]>> {
    const { data, error } = await createClient()
      .from("reports")
      .select("id, reason, details, status, created_at, reporter:profiles!reports_reporter_id_fkey(display_name)")
      .in("id", ids)
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: "Não foi possível carregar as denúncias." };
    return { ok: true, data: data as unknown as ReportDetail[] };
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
