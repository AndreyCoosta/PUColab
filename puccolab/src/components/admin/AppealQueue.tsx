"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Scale, X } from "lucide-react";
import { APPEAL_STATUS_LABEL, appealsApi, decisionLabel, type AdminAppeal, type AppealFilter, type AppealStatus } from "@/lib/appeals";
import { formatDateTime } from "@/lib/account";
import { reasonLabel } from "@/lib/reports";
import { timeAgo } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";
import UserContextPanel, { RestrictionTag } from "@/components/admin/UserContextPanel";

const FILTERS: { id: AppealFilter; label: string }[] = [
  { id: "pending", label: "Esperando decisão" },
  { id: "decided", label: "Decididos" },
  { id: "all", label: "Todos" },
];

const STATUS_STYLE: Record<AppealStatus, string> = {
  pending: "bg-gold-mist text-gold-deep",
  accepted: "bg-green-mist text-green-deep",
  denied: "bg-red-mist text-red-deep",
};

type Deciding = { a: AdminAppeal; accept: boolean };

/**
 * Apelos (etapa 3): quem foi punido pede revisão. Aceitar desfaz a decisão (o conteúdo volta ou a
 * punição da conta sai); negar mantém, com resposta obrigatória. A pessoa recebe a resposta.
 */
export default function AppealQueue({ onChanged, focus }: { onChanged: () => void; focus?: string }) {
  const reloadItems = useStore((s) => s.load);
  const showToast = useUI((s) => s.showToast);
  const [filter, setFilter] = useState<AppealFilter>(focus ? "all" : "pending");
  const [rows, setRows] = useState<AdminAppeal[] | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const focusedOnce = useRef(false);

  useEffect(() => {
    let alive = true;
    appealsApi.queue(filter).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setRows(res.data);
        setError("");
      } else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [filter, version]);

  // Vindo de uma notificação: rola até o apelo do conteúdo citado, uma vez.
  useEffect(() => {
    if (!focus || !rows || focusedOnce.current) return;
    const hit = rows.find((r) => r.id === focus || r.item_id === focus || r.comment_id === focus);
    const el = hit && document.getElementById(`apelo-${hit.id}`);
    if (!el) return;
    focusedOnce.current = true;
    setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  }, [rows, focus]);

  async function decide() {
    if (!deciding) return;
    setBusy(true);
    const res = await appealsApi.decide(deciding.a.id, deciding.accept, reply);
    setBusy(false);
    if (!res.ok) return showToast(res.error);
    showToast(deciding.accept ? "Apelo aceito: a decisão foi desfeita e a pessoa foi avisada." : "Apelo negado. A pessoa recebeu a resposta.");
    setDeciding(null);
    setVersion((v) => v + 1);
    await reloadItems();
    onChanged();
  }

  const replyMissing = deciding && !deciding.accept && reply.trim().length === 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full px-3 py-1.5 text-[.84rem] font-medium ${filter === f.id ? "bg-ink text-paper" : "bg-chip text-stone hover:text-ink"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-xl bg-red-mist px-4 py-3 text-[.88rem] text-red-deep">{error}</p>
      ) : !rows ? (
        <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-rule bg-surface px-5 py-10 text-center text-[.9rem] text-stone">
          {filter === "pending" ? "Nenhum apelo esperando decisão." : "Nenhum apelo aqui."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((a) => (
            <AppealCard
              key={a.id}
              a={a}
              highlighted={!!focus && (a.id === focus || a.item_id === focus || a.comment_id === focus)}
              busy={busy}
              onDecide={(accept) => {
                setReply("");
                setDeciding({ a, accept });
              }}
              onContextChanged={() => setVersion((v) => v + 1)}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deciding !== null}
        title={deciding?.accept ? "Aceitar o apelo?" : "Negar o apelo?"}
        tone={deciding?.accept ? "primary" : "danger"}
        message={
          deciding && (
            <>
              <p>
                {deciding.accept
                  ? deciding.a.target_type === "sanction"
                    ? "A punição da conta sai na hora e ela volta ao normal."
                    : "O conteúdo volta a aparecer para todos. Se a remoção veio de denúncias, elas passam a contar como improcedentes."
                  : deciding.a.decision === "ban"
                    ? "O banimento continua e a conta fica banida definitivamente."
                    : "A decisão continua valendo."}{" "}
                {deciding.a.user_name ?? "A pessoa"} recebe um aviso com a resposta.
              </p>
              <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
                Resposta para quem apelou {deciding.accept ? "(opcional)" : "(obrigatória)"}
                <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={1000} className="field resize-y" />
              </label>
            </>
          )
        }
        confirmLabel={deciding?.accept ? "Aceitar apelo" : "Negar apelo"}
        busyLabel="Aguarde…"
        busy={busy}
        confirmDisabled={!!replyMissing}
        onConfirm={decide}
        onCancel={() => setDeciding(null)}
      />
    </div>
  );
}

function AppealCard({
  a,
  highlighted,
  busy,
  onDecide,
  onContextChanged,
}: {
  a: AdminAppeal;
  highlighted: boolean;
  busy: boolean;
  onDecide: (accept: boolean) => void;
  onContextChanged: () => void;
}) {
  const href =
    a.item_id && a.item_kind ? `/${a.item_kind}/${a.item_id}${a.comment_id ? `#comentario-${a.comment_id}` : ""}` : null;
  const pending = a.status === "pending";

  return (
    <article
      id={`apelo-${a.id}`}
      className={`scroll-mt-24 overflow-hidden rounded-xl border bg-surface ${highlighted ? "border-blue ring-2 ring-blue/30" : "border-rule"}`}
    >
      <div className="px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-[.74rem] font-semibold">
          <span className={`rounded px-2 py-[3px] ${STATUS_STYLE[a.status]}`}>{APPEAL_STATUS_LABEL[a.status]}</span>
          <span className="rounded bg-chip px-2 py-[3px] text-stone">{decisionLabel(a.target_type, a.decision)}</span>
          <RestrictionTag restriction={a.user_restriction} />
          {!a.still_active && pending && (
            <span className="rounded bg-green-mist px-2 py-[3px] text-green-deep">A decisão já foi desfeita</span>
          )}
          <span className="ml-auto font-normal text-stone-light">{timeAgo(a.created_at)}</span>
        </div>

        <p className="mt-2 text-[.92rem]">
          <strong>{a.user_name ?? "Conta apagada"}</strong> pede a revisão{" "}
          {a.target_type === "sanction" ? (a.decision === "ban" ? "do banimento da conta" : "da suspensão da conta") : null}
          {a.target_title && (
            <>
              {a.target_type === "sanction" ? " (por " : "de "}“{a.target_title}”{a.target_type === "sanction" ? ")" : ""}
            </>
          )}
          .
        </p>
        {a.comment_body && <p className="mt-1 line-clamp-3 rounded-lg bg-paper px-3 py-2 text-[.84rem] text-stone">{a.comment_body}</p>}

        <div className="mt-3 rounded-lg border border-rule p-3 text-[.84rem]">
          <p className="text-[.74rem] font-semibold uppercase tracking-wide text-stone">Decisão apelada</p>
          <p className="mt-0.5 text-stone">
            {formatDateTime(a.decision_at)}
            {a.decision_ends_at ? ` · até ${formatDateTime(a.decision_ends_at)}` : ""}
          </p>
          {a.decision_reasons.length > 0 && <p className="mt-0.5">Motivos: {a.decision_reasons.map(reasonLabel).join(", ")}</p>}
          {a.decision_note && <p className="mt-0.5 whitespace-pre-wrap">Justificativa: {a.decision_note}</p>}
        </div>

        <div className="mt-2 rounded-lg bg-blue-mist/50 p-3 text-[.88rem]">
          <p className="flex items-center gap-1.5 text-[.74rem] font-semibold uppercase tracking-wide text-blue-deep">
            <Scale size={13} /> O apelo
          </p>
          <p className="mt-1 whitespace-pre-wrap text-ink">{a.message}</p>
        </div>

        {!pending && (
          <p className="mt-2 text-[.84rem] text-stone">
            {a.status === "accepted" ? "Aceito" : "Negado"}
            {a.decided_by_name ? ` por ${a.decided_by_name}` : ""}
            {a.decided_at ? ` · ${formatDateTime(a.decided_at)}` : ""}
            {a.reply ? ` — “${a.reply}”` : ""}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {pending && (
            <>
              <button type="button" disabled={busy} onClick={() => onDecide(true)} className="btn btn-primary disabled:opacity-60">
                <Check size={14} /> Aceitar apelo
              </button>
              <button type="button" disabled={busy} onClick={() => onDecide(false)} className="btn btn-ghost disabled:opacity-60">
                <X size={14} /> Negar apelo
              </button>
            </>
          )}
          {href && (
            <Link href={href} className="btn btn-ghost">
              <ExternalLink size={14} /> Ver {a.target_type === "comment" ? "comentário" : "publicação"}
            </Link>
          )}
        </div>
      </div>
      <UserContextPanel userId={a.user_id} name={a.user_name} onChanged={onContextChanged} />
    </article>
  );
}
