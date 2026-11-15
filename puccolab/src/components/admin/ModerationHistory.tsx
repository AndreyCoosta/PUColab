"use client";

import { useEffect, useState } from "react";
import { adminApi, LOG_ACTION_LABEL, type LogEntry } from "@/lib/admin";
import { reasonLabel } from "@/lib/reports";
import { timeAgo } from "@/lib/utils";
import { formatDateTime } from "@/lib/account";

/** Ações sobre a conta (e não sobre um conteúdo). */
const ACCOUNT_ACTIONS = new Set(["suspend_user", "ban_user", "lift_sanction"]);

/** Apelos (0034): o pedido (feito pela própria pessoa) e a decisão do admin. */
const APPEAL_ACTIONS = new Set(["appeal", "appeal_accept", "appeal_deny"]);

const ACTION_TONE: Record<string, string> = {
  punish: "bg-red-mist text-red-deep",
  delete: "bg-red-mist text-red-deep",
  suspend: "bg-red-mist text-red-deep",
  absolve: "bg-green-mist text-green-deep",
  restore: "bg-green-mist text-green-deep",
  unsuspend: "bg-green-mist text-green-deep",
  suspend_user: "bg-gold-mist text-gold-deep",
  ban_user: "bg-red-mist text-red-deep",
  lift_sanction: "bg-green-mist text-green-deep",
  appeal: "bg-blue-mist text-blue-deep",
  appeal_accept: "bg-green-mist text-green-deep",
  appeal_deny: "bg-red-mist text-red-deep",
};

/** Histórico de moderação: quem fez o quê, em qual conteúdo, com quais motivos e justificativa. */
export default function ModerationHistory() {
  const [rows, setRows] = useState<LogEntry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    adminApi.log(150).then((res) => {
      if (!alive) return;
      if (res.ok) setRows(res.data);
      else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (error) return <p className="rounded-xl bg-red-mist px-4 py-3 text-[.88rem] text-red-deep">{error}</p>;
  if (!rows) return <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>;
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-rule bg-surface px-5 py-10 text-center text-[.9rem] text-stone">
        Nenhuma ação de moderação registrada ainda.
      </p>
    );
  }

  return (
    <ol className="divide-y divide-rule rounded-xl border border-rule bg-surface">
      {rows.map((r) => {
        const account = ACCOUNT_ACTIONS.has(r.action);
        const appeal = APPEAL_ACTIONS.has(r.action);
        const about = r.target_type ? (r.target_type === "comment" ? `um comentário em “${r.target_title ?? "publicação"}”` : `“${r.target_title ?? "publicação"}”`) : r.target_title ? `a punição da conta (por “${r.target_title}”)` : "a punição da conta";
        const target = r.target_type === "comment" ? `um comentário em “${r.target_title ?? "publicação"}”` : `“${r.target_title ?? "publicação"}”`;
        return (
          <li key={r.id} className="px-4 py-3 text-[.86rem]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`rounded px-1.5 py-px text-[.7rem] font-semibold ${ACTION_TONE[r.action] ?? "bg-chip text-stone"}`}>
                {appeal ? "Apelo" : account ? "Conta" : r.action === "assign" || r.action === "release" ? "Análise" : (LOG_ACTION_LABEL[r.action] ?? r.action).split(" ")[0]}
              </span>
              {appeal ? (
                r.action === "appeal" ? (
                  <span>
                    <strong>{r.target_user?.display_name ?? "Conta apagada"}</strong> apelou da decisão sobre {about}
                  </span>
                ) : (
                  <span>
                    <strong>{r.admin?.display_name ?? "Admin"}</strong> {LOG_ACTION_LABEL[r.action]} <strong>{r.target_user?.display_name ?? "conta apagada"}</strong>{" "}
                    <span className="text-stone">sobre {about}</span>
                  </span>
                )
              ) : account ? (
                <span>
                  <strong>{r.admin?.display_name ?? "Admin"}</strong> {LOG_ACTION_LABEL[r.action]} <strong>{r.target_user?.display_name ?? "conta apagada"}</strong>
                  {r.action === "suspend_user" && r.ends_at ? ` até ${formatDateTime(r.ends_at)}` : ""}
                  {r.target_title ? <span className="text-stone"> · por “{r.target_title}”</span> : null}
                </span>
              ) : (
              <span>
                <strong>{r.admin?.display_name ?? "Admin"}</strong> {LOG_ACTION_LABEL[r.action] ?? r.action}{" "}
                {target}
                {r.target_user?.display_name ? <span className="text-stone"> (de {r.target_user.display_name})</span> : null}
              </span>
              )}
              <span className="ml-auto text-[.76rem] text-stone-light">{timeAgo(r.created_at)}</span>
            </div>
            {r.reasons && r.reasons.length > 0 && (
              <p className="mt-1 text-[.8rem] text-stone">Motivos: {r.reasons.map(reasonLabel).join(", ")}</p>
            )}
            {r.note && <p className="mt-0.5 text-[.8rem] text-stone">“{r.note}”</p>}
          </li>
        );
      })}
    </ol>
  );
}
