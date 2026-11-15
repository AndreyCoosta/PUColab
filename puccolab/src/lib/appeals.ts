/**
 * Apelos (etapa 3 da moderação, migração 0034). Quem foi punido pede que a decisão seja revista,
 * uma vez por decisão: publicação removida ou suspensa, comentário removido, suspensão ou
 * banimento da conta. Um admin aceita (a decisão é desfeita) ou nega (com resposta).
 */
import { createClient } from "@/lib/supabase/client";
import type { AccountAppeal, SanctionKind } from "@/lib/account";

export type AppealTarget = "item" | "comment" | "sanction";
export type AppealStatus = "pending" | "accepted" | "denied";
/** Qual decisão foi apelada. */
export type AppealDecision = "removed" | "suspended" | SanctionKind;

/** O apelo como a própria pessoa vê (situação + resposta da moderação). */
export type MyAppeal = AccountAppeal;

/** O apelo como aparece na fila do painel. */
export type AdminAppeal = MyAppeal & {
  target_type: AppealTarget;
  decision: AppealDecision;
  decision_at: string;
  decision_reasons: string[];
  decision_note: string | null;
  decision_ends_at: string | null;
  target_title: string | null;
  message: string;
  user_id: string;
  user_name: string | null;
  user_restriction: SanctionKind | null;
  item_id: string | null;
  item_kind: "post" | "material" | null;
  comment_id: string | null;
  comment_body: string | null;
  sanction_id: string | null;
  decided_by_name: string | null;
  /** A decisão ainda vale (outro admin pode já ter desfeito). */
  still_active: boolean;
};

export type AppealFilter = "pending" | "decided" | "all";

export const APPEAL_MIN = 10;
export const APPEAL_MAX = 2000;

export const APPEAL_STATUS_LABEL: Record<AppealStatus, string> = {
  pending: "Em análise",
  accepted: "Aceito",
  denied: "Negado",
};

/** "a remoção desta publicação", "o banimento da conta"… (para "Fazer apelo d…"). */
export function decisionLabel(target: AppealTarget, decision: AppealDecision) {
  if (target === "sanction") return decision === "ban" ? "Banimento da conta" : "Suspensão da conta";
  if (target === "comment") return "Remoção de comentário";
  return decision === "suspended" ? "Suspensão de publicação" : "Remoção de publicação";
}

/** Texto do apelo é válido? Devolve a mensagem de erro ou null. */
export function appealMessageError(text: string) {
  const n = text.trim().length;
  if (n < APPEAL_MIN) return `Explique o apelo (pelo menos ${APPEAL_MIN} caracteres).`;
  if (n > APPEAL_MAX) return `O apelo pode ter no máximo ${APPEAL_MAX} caracteres.`;
  return null;
}

/**
 * O apelo encontrado vale para a decisão de agora? Cada nova punição é uma decisão nova
 * (comparada pelo instante em que foi tomada), e pode ser apelada de novo.
 */
export function sameDecision(appealDecisionAt: string, decisionAt: string) {
  return new Date(appealDecisionAt).getTime() === new Date(decisionAt).getTime();
}

type Res<T> = { ok: true; data: T } | { ok: false; error: string };

export const appealsApi = {
  async submit(target: AppealTarget, id: string, message: string): Promise<Res<string>> {
    const { data, error } = await createClient().rpc("submit_appeal", { p_target_type: target, p_id: id, p_message: message });
    if (error) return { ok: false, error: error.message || "Não foi possível enviar o apelo." };
    return { ok: true, data: data as string };
  },

  /** O apelo mais recente da pessoa sobre um conteúdo, se for da decisão de agora (o RLS só deixa ler os próprios). */
  async mineFor(target: "item" | "comment", id: string, decisionAt: string): Promise<Res<MyAppeal | null>> {
    const { data, error } = await createClient()
      .from("appeals")
      .select("id, status, reply, created_at, decided_at, decision_at")
      .eq("target_type", target)
      .eq(target === "item" ? "item_id" : "comment_id", id)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { ok: false, error: "Não foi possível ver o apelo." };
    const row = (data ?? [])[0] as (MyAppeal & { decision_at: string }) | undefined;
    return { ok: true, data: row && sameDecision(row.decision_at, decisionAt) ? row : null };
  },

  queue: async (filter: AppealFilter): Promise<Res<AdminAppeal[]>> => {
    const { data, error } = await createClient().rpc("admin_appeal_queue", { p_filter: filter });
    if (error) return { ok: false, error: error.message || "Não foi possível carregar os apelos." };
    return { ok: true, data: (data ?? []) as AdminAppeal[] };
  },

  decide: async (appealId: string, accept: boolean, reply: string): Promise<Res<null>> => {
    const { error } = await createClient().rpc("admin_decide_appeal", { p_appeal: appealId, p_accept: accept, p_reply: reply });
    if (error) return { ok: false, error: error.message || "Não foi possível decidir o apelo." };
    return { ok: true, data: null };
  },
};
