"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, ChevronDown, ExternalLink, Gavel, RotateCcw, Scale, UserCheck, UserMinus } from "lucide-react";
import {
  adminApi,
  REPORT_STATUS_LABEL,
  VERDICT_LABEL,
  type CaseFilter,
  type ModerationCase,
  type ReportDetail,
  type ReporterStats,
  type Verdict,
} from "@/lib/admin";
import { REPORTER_BADGE_LABEL, reporterBadge, type ReporterBadge } from "@/lib/account";
import AccountSanctionFields, { choiceEndsAt, choiceValid, initialChoice, type SanctionChoice } from "@/components/admin/AccountSanctionFields";
import UserContextPanel, { RestrictionTag } from "@/components/admin/UserContextPanel";
import { reasonLabel } from "@/lib/reports";
import { timeAgo } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";

const FILTERS: { id: CaseFilter; label: string }[] = [
  { id: "active", label: "Ativos" },
  { id: "open", label: "Sem responsável" },
  { id: "reviewing", label: "Em análise" },
  { id: "closed", label: "Encerrados" },
  { id: "all", label: "Todos" },
];

const VERDICT_STYLE: Record<Verdict, string> = {
  pending: "bg-gold-mist text-gold-deep",
  absolved: "bg-green-mist text-green-deep",
  confirmed: "bg-red-mist text-red-deep",
  moot: "bg-chip text-stone",
};

type Decision = { c: ModerationCase; mode: "absolve" | "punish" };

const BADGE_STYLE: Record<ReporterBadge, string> = {
  trusted: "bg-green-mist text-green-deep",
  neutral: "bg-chip text-stone",
  unreliable: "bg-red-mist text-red-deep",
  new: "bg-chip text-stone-light",
};

/**
 * Casos de moderação: cada conteúdo denunciado, com as denúncias por motivo.
 * Assumir a análise mostra aos outros admins quem está com o caso. "Absolver" encerra os
 * motivos escolhidos (os outros seguem em análise); "Aplicar punição" confirma motivos, exige
 * justificativa e esconde o conteúdo.
 */
export default function CaseQueue({ onChanged, focus }: { onChanged: () => void; focus?: string }) {
  const me = useStore((s) => s.user?.id);
  const reloadItems = useStore((s) => s.load);
  const showToast = useUI((s) => s.showToast);
  // Vindo de uma notificação (alvo), mostra todos para o caso aparecer mesmo se já encerrado.
  const [filter, setFilter] = useState<CaseFilter>(focus ? "all" : "active");
  const [cases, setCases] = useState<ModerationCase[] | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [takeOver, setTakeOver] = useState<ModerationCase | null>(null);
  const [busy, setBusy] = useState(false);
  const focusedOnce = useRef(false);

  useEffect(() => {
    let alive = true;
    adminApi.caseQueue(filter).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setCases(res.data);
        setError("");
      } else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [filter, version]);

  // Rola até o caso citado na notificação, uma vez.
  useEffect(() => {
    if (!focus || !cases || focusedOnce.current) return;
    const el = document.getElementById(`caso-${focus}`);
    if (!el) return;
    focusedOnce.current = true;
    setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  }, [cases, focus]);

  const refresh = useCallback(
    async (message: string) => {
      showToast(message);
      setVersion((v) => v + 1);
      await reloadItems();
      onChanged();
    },
    [showToast, reloadItems, onChanged],
  );

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string) {
    setBusy(true);
    const res = await action();
    setBusy(false);
    if (!res.ok) {
      showToast(res.error);
      setVersion((v) => v + 1);
      return false;
    }
    await refresh(message);
    return true;
  }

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
      ) : !cases ? (
        <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>
      ) : cases.length === 0 ? (
        <p className="rounded-xl border border-dashed border-rule bg-surface px-5 py-10 text-center text-[.9rem] text-stone">
          {filter === "active" ? "Nenhum caso aberto. 🎉" : "Nenhum caso aqui."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {cases.map((c) => (
            <CaseCard
              key={c.id}
              c={c}
              me={me}
              highlighted={!!focus && (c.target_type === "comment" ? c.comment_id === focus : c.item_id === focus)}
              busy={busy}
              onAssign={() =>
                c.assigned_to && c.assigned_to !== me
                  ? setTakeOver(c)
                  : run(() => adminApi.assignCase(c.id), "Você assumiu a análise deste caso.")
              }
              onRelease={() => run(() => adminApi.releaseCase(c.id), "Você largou a análise. O caso voltou para a fila.")}
              onDecide={(mode) => setDecision({ c, mode })}
              onSuspend={() => run(() => adminApi.suspend(c.item_id!, "Em análise pela moderação"), "Publicação suspensa durante a análise.")}
              onUnsuspend={() => run(() => adminApi.unsuspend(c.item_id!), "Publicação reativada.")}
              onContextChanged={() => setVersion((v) => v + 1)}
              onRestore={() =>
                run(
                  () => adminApi.restore(c.target_type, (c.target_type === "item" ? c.item_id : c.comment_id)!, "Restaurado pela moderação."),
                  "Conteúdo restaurado. O autor foi avisado.",
                )
              }
            />
          ))}
        </div>
      )}

      {decision && (
        <DecisionDialog
          key={`${decision.c.id}-${decision.mode}`}
          decision={decision}
          busy={busy}
          onCancel={() => setDecision(null)}
          onConfirm={async (reasons, note, account) => {
            const { c, mode } = decision;
            const ok = await run(
              async () => {
                if (mode === "absolve") return adminApi.absolve(c.id, reasons, note);
                const res = await adminApi.punish(c.id, reasons, note);
                if (!res.ok || account.kind === "none" || !c.author_id) return res;
                // O conteúdo já foi escondido; a conta é punida em seguida, ligada ao caso.
                const s = await adminApi.sanctionUser(c.author_id, {
                  kind: account.kind,
                  endsAt: choiceEndsAt(account),
                  note,
                  reasons,
                  caseId: c.id,
                });
                return s.ok ? { ok: true as const } : { ok: false as const, error: `O conteúdo foi escondido, mas a conta não foi punida: ${s.error}` };
              },
              mode === "absolve"
                ? "Motivos absolvidos."
                : account.kind === "ban"
                  ? "Punição aplicada: conteúdo escondido e conta banida."
                  : account.kind === "suspension"
                    ? "Punição aplicada: conteúdo escondido e conta suspensa."
                    : "Punição aplicada: o conteúdo foi escondido e o autor avisado.",
            );
            if (ok) setDecision(null);
          }}
        />
      )}

      <ConfirmDialog
        open={takeOver !== null}
        title="Assumir este caso no lugar?"
        message={
          <p>
            Este caso está em análise por <strong className="text-ink">{takeOver?.assigned_name ?? "outro admin"}</strong>. Se você assumir, ele
            deixa de ser o responsável.
          </p>
        }
        confirmLabel="Assumir no lugar"
        tone="primary"
        busy={busy}
        onConfirm={async () => {
          const c = takeOver!;
          const ok = await run(() => adminApi.assignCase(c.id, true), "Você assumiu a análise deste caso.");
          if (ok) setTakeOver(null);
        }}
        onCancel={() => setTakeOver(null)}
      />
    </div>
  );
}

function CaseCard({
  c,
  me,
  highlighted,
  busy,
  onAssign,
  onRelease,
  onDecide,
  onSuspend,
  onUnsuspend,
  onRestore,
  onContextChanged,
}: {
  c: ModerationCase;
  me: string | undefined;
  highlighted: boolean;
  busy: boolean;
  onAssign: () => void;
  onRelease: () => void;
  onDecide: (mode: "absolve" | "punish") => void;
  onSuspend: () => void;
  onUnsuspend: () => void;
  onRestore: () => void;
  onContextChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<ReportDetail[] | null>(null);
  const [stats, setStats] = useState<Record<string, ReporterStats>>({});
  const closed = c.status === "closed";
  const mine = c.assigned_to !== null && c.assigned_to === me;
  const someoneElse = c.assigned_to !== null && !mine;
  const pending = c.reasons.filter((r) => r.verdict === "pending");
  const kindLabel = c.target_type === "comment" ? "Comentário" : c.item_kind === "material" ? "Material" : "Publicação";
  const href =
    c.item_id && c.item_kind && c.target_exists
      ? `/${c.item_kind}/${c.item_id}${c.target_type === "comment" && c.comment_id ? `#comentario-${c.comment_id}` : ""}`
      : null;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !details) {
      const res = await adminApi.caseReports(c.id);
      const list = res.ok ? res.data : [];
      setDetails(list);
      // Taxa de acerto de cada denunciante (só admins veem).
      const ids = [...new Set(list.map((d) => d.reporter_id).filter((x): x is string => !!x))];
      if (ids.length) {
        const st = await adminApi.reporterStats(ids);
        if (st.ok) setStats(Object.fromEntries(st.data.map((s) => [s.user_id, s])));
      }
    }
  }

  const status = closed
    ? { text: `Encerrado · ${c.outcome === "punished" ? "punido" : "absolvido"}`, cls: "bg-chip text-stone" }
    : c.status === "reviewing"
      ? { text: `Em análise por ${mine ? "você" : (c.assigned_name ?? "outro admin")}`, cls: "bg-gold-mist text-gold-deep" }
      : { text: "Aberto · sem responsável", cls: "bg-red-mist text-red-deep" };

  return (
    <article
      id={`caso-${c.target_type === "comment" ? c.comment_id : c.item_id}`}
      className={`scroll-mt-24 rounded-xl border bg-surface ${
        highlighted ? "border-gold ring-2 ring-gold/40" : !closed && c.status === "open" ? "border-red/30" : "border-rule"
      }`}
    >
      <div className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[.72rem] font-semibold">
          <span className="rounded bg-chip px-2 py-[3px] text-stone">{kindLabel}</span>
          {c.item_is_test && <span className="rounded bg-gold-mist px-2 py-[3px] text-gold-deep">Teste</span>}
          {c.item_suspended && <span className="rounded bg-red-mist px-2 py-[3px] text-red-deep">Suspensa</span>}
          {c.target_removed && <span className="rounded bg-red-mist px-2 py-[3px] text-red-deep">Removido</span>}
          {!c.target_exists && <span className="rounded bg-chip px-2 py-[3px] text-stone-light">Já apagado</span>}
          <RestrictionTag restriction={c.author_restriction} />
          <span className={`ml-auto rounded px-2 py-[3px] ${status.cls}`}>{status.text}</span>
        </div>

        <p className="font-semibold leading-snug">
          {c.target_type === "comment" ? `Comentário em “${c.title ?? "publicação"}”` : (c.title ?? "Sem título")}
        </p>
        {c.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[.86rem] text-stone">{c.body}</p>}
        <p className="mt-2 text-[.78rem] text-stone-light">
          Autor: {c.author_name ?? "—"} · {c.total_reports} {c.total_reports === 1 ? "denúncia" : "denúncias"}
          {c.last_reported_at ? ` · última ${timeAgo(c.last_reported_at)}` : ""}
        </p>

        <ul className="mt-2.5 flex flex-col gap-1">
          {c.reasons.map((r) => (
            <li key={r.reason} className="flex items-center gap-2 text-[.84rem]">
              <span className="min-w-0 flex-1">
                {reasonLabel(r.reason)} <span className="text-stone-light">×{r.count}</span>
              </span>
              <span className={`rounded px-1.5 py-px text-[.7rem] font-semibold ${VERDICT_STYLE[r.verdict]}`}>{VERDICT_LABEL[r.verdict]}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex flex-wrap gap-2">
          {href && (
            <Link href={href} className="btn btn-ghost">
              <ExternalLink size={14} /> Abrir
            </Link>
          )}
          {!closed && (
            <>
              {mine ? (
                <button type="button" disabled={busy} onClick={onRelease} className="btn btn-ghost disabled:opacity-60">
                  <UserMinus size={14} /> Largar análise
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={onAssign} className="btn btn-ghost disabled:opacity-60">
                  <UserCheck size={14} /> {someoneElse ? "Assumir no lugar" : "Assumir análise"}
                </button>
              )}
              <button
                type="button"
                disabled={busy || someoneElse || pending.length === 0}
                title={someoneElse ? "Assuma o caso para decidir" : undefined}
                onClick={() => onDecide("absolve")}
                className="btn btn-ghost text-green-deep hover:bg-green-mist disabled:opacity-50"
              >
                <Scale size={14} /> Absolver…
              </button>
              <button
                type="button"
                disabled={busy || someoneElse || pending.length === 0 || !c.target_exists}
                title={someoneElse ? "Assuma o caso para decidir" : undefined}
                onClick={() => onDecide("punish")}
                className="btn btn-ghost text-red-deep hover:bg-red-mist disabled:opacity-50"
              >
                <Gavel size={14} /> Aplicar punição…
              </button>
              {c.target_type === "item" && c.target_exists && !c.target_removed &&
                (c.item_suspended ? (
                  <button type="button" disabled={busy || someoneElse} onClick={onUnsuspend} className="btn btn-ghost disabled:opacity-50">
                    <RotateCcw size={14} /> Reativar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || someoneElse}
                    onClick={onSuspend}
                    title="Esconde a publicação enquanto o caso está em análise"
                    className="btn btn-ghost disabled:opacity-50"
                  >
                    <Ban size={14} /> Suspender durante a análise
                  </button>
                ))}
            </>
          )}
          {closed && c.target_removed && (
            <button type="button" disabled={busy} onClick={onRestore} className="btn btn-ghost disabled:opacity-60">
              <RotateCcw size={14} /> Restaurar conteúdo
            </button>
          )}
        </div>
      </div>

      {c.author_id && <UserContextPanel key={`${c.author_id}-${c.author_restriction}`} userId={c.author_id} name={c.author_name} onChanged={onContextChanged} />}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between border-t border-rule px-4 py-2.5 text-left text-[.82rem] font-medium text-stone hover:bg-paper"
      >
        Ver as denúncias
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="divide-y divide-rule border-t border-rule">
          {!details ? (
            <li className="px-4 py-3 text-[.84rem] text-stone-light">Carregando…</li>
          ) : (
            details.map((d) => (
              <li key={d.id} className="px-4 py-3 text-[.84rem]">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{reasonLabel(d.reason)}</strong>
                  <span className="rounded bg-chip px-1.5 py-px text-[.72rem] text-stone">{REPORT_STATUS_LABEL[d.status] ?? d.status}</span>
                  <span className="text-[.76rem] text-stone-light">
                    por {d.reporter?.display_name ?? "conta apagada"} · {timeAgo(d.created_at)}
                  </span>
                </div>
                {d.reporter_id && stats[d.reporter_id] && <ReporterLine s={stats[d.reporter_id]} />}
                {d.details && <p className="mt-1 whitespace-pre-wrap text-stone">{d.details}</p>}
              </li>
            ))
          )}
        </ul>
      )}
    </article>
  );
}

/** Taxa de acerto do denunciante: "8 de 10 denúncias confirmadas" + selo. */
function ReporterLine({ s }: { s: ReporterStats }) {
  const decided = s.confirmed + s.dismissed;
  const badge = reporterBadge(s.confirmed, s.dismissed);
  return (
    <p className="mt-1 flex flex-wrap items-center gap-2 text-[.76rem] text-stone">
      <span>
        {decided === 0
          ? "Nenhuma denúncia decidida ainda"
          : `${s.confirmed} de ${decided} ${decided === 1 ? "denúncia confirmada" : "denúncias confirmadas"}`}
        {s.pending > 0 ? ` · ${s.pending} em aberto` : ""}
      </span>
      <span className={`rounded px-1.5 py-px font-semibold ${BADGE_STYLE[badge]}`}>{REPORTER_BADGE_LABEL[badge]}</span>
    </p>
  );
}

/** Absolver ou aplicar punição: escolhe os motivos (só os pendentes) e escreve a justificativa. */
function DecisionDialog({
  decision,
  busy,
  onCancel,
  onConfirm,
}: {
  decision: Decision;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reasons: string[], note: string, account: SanctionChoice) => void;
}) {
  const { c, mode } = decision;
  const pending = c.reasons.filter((r) => r.verdict === "pending");
  const [chosen, setChosen] = useState<string[]>(pending.length === 1 ? [pending[0].reason] : []);
  const [note, setNote] = useState("");
  const [account, setAccount] = useState<SanctionChoice>(initialChoice());
  const punish = mode === "punish";
  const noteOk = !punish || note.trim().length >= 5;
  const toggle = (r: string) => setChosen((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  const leftover = pending.length - chosen.length;

  return (
    <ConfirmDialog
      open
      title={punish ? "Aplicar punição" : "Absolver motivos"}
      tone={punish ? "danger" : "primary"}
      message={
        <>
          <p>
            {punish
              ? "Marque os motivos que a moderação confirma. O conteúdo será escondido (não é apagado) e o autor recebe os motivos e a justificativa."
              : "Marque os motivos que não procedem. Eles não poderão mais ser usados contra este conteúdo."}
          </p>
          <fieldset className="mt-2 flex flex-col gap-1.5">
            <legend className="sr-only">Motivos</legend>
            {pending.map((r) => (
              <label
                key={r.reason}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[.88rem] text-ink ${
                  chosen.includes(r.reason) ? (punish ? "border-red bg-red-mist" : "border-green bg-green-mist") : "border-rule"
                }`}
              >
                <input type="checkbox" checked={chosen.includes(r.reason)} onChange={() => toggle(r.reason)} />
                <span className="flex-1">{reasonLabel(r.reason)}</span>
                <span className="text-[.76rem] text-stone-light">×{r.count}</span>
              </label>
            ))}
          </fieldset>
          {!punish && chosen.length > 0 && leftover > 0 && (
            <p className="text-[.8rem] text-gold-deep">
              {leftover} {leftover === 1 ? "motivo continua" : "motivos continuam"} em análise.
            </p>
          )}
          {punish && leftover > 0 && chosen.length > 0 && (
            <p className="text-[.8rem] text-stone">Os motivos não marcados ficam “sem decisão” e o caso é encerrado.</p>
          )}
          <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
            {punish ? "Justificativa (obrigatória, vai para o autor)" : "Observação (opcional, fica no histórico)"}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="field resize-y" />
          </label>
          {punish && c.author_id && (
            <AccountSanctionFields value={account} onChange={setAccount} authorName={c.author_name} restriction={c.author_restriction} />
          )}
        </>
      }
      confirmLabel={punish ? (account.kind === "ban" ? "Punir e banir" : account.kind === "suspension" ? "Punir e suspender" : "Aplicar punição") : "Absolver"}
      busyLabel="Aguarde…"
      busy={busy}
      confirmDisabled={chosen.length === 0 || !noteOk || (punish && !choiceValid(account))}
      onConfirm={() => onConfirm(chosen, note, account)}
      onCancel={onCancel}
    />
  );
}
