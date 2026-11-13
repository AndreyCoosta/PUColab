"use client";

import { useEffect, useState } from "react";
import { Ban, ChevronDown, Clock, Undo2, UserRound } from "lucide-react";
import { adminApi, type Sanction, type UserContext } from "@/lib/admin";
import { formatDateTime } from "@/lib/account";
import { reasonLabel } from "@/lib/reports";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";

const KIND_LABEL = { suspension: "Suspensão", ban: "Banimento" } as const;

/** Selo da situação atual da conta (para os cards do painel). */
export function RestrictionTag({ restriction }: { restriction: "suspension" | "ban" | null }) {
  if (!restriction) return null;
  return restriction === "ban" ? (
    <span className="rounded bg-red-mist px-2 py-[3px] text-red-deep">Autor banido</span>
  ) : (
    <span className="rounded bg-gold-mist px-2 py-[3px] text-gold-deep">Autor suspenso</span>
  );
}

/**
 * Contexto do autor, aberto sob demanda: o que já foi moderado dele, a punição atual
 * (com "Retirar punição") e as anteriores. Só admins (a função do banco confere).
 */
export default function UserContextPanel({ userId, name, onChanged }: { userId: string; name: string | null; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-rule">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[.82rem] font-medium text-stone hover:bg-paper"
      >
        <span className="flex items-center gap-1.5">
          <UserRound size={14} /> Histórico de {name ?? "quem publicou"}
        </span>
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <ContextBody userId={userId} onChanged={onChanged} />}
    </div>
  );
}

function ContextBody({ userId, onChanged }: { userId: string; onChanged?: () => void }) {
  const showToast = useUI((s) => s.showToast);
  const [ctx, setCtx] = useState<UserContext | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [lifting, setLifting] = useState<Sanction | null>(null);
  const [liftNote, setLiftNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    adminApi.userContext(userId).then((res) => {
      if (!alive) return;
      if (res.ok && res.data) {
        setCtx(res.data);
        setError("");
      } else setError(res.ok ? "Conta não encontrada." : res.error);
    });
    return () => {
      alive = false;
    };
  }, [userId, version]);

  if (error) return <p className="px-4 pb-3 text-[.84rem] text-red-deep">{error}</p>;
  if (!ctx) return <p className="px-4 pb-3 text-[.84rem] text-stone-light">Carregando…</p>;

  const stats: [string, number, boolean][] = [
    ["publicações", ctx.items, false],
    ["comentários", ctx.comments, false],
    ["publicações suspensas", ctx.items_suspended, true],
    ["publicações removidas", ctx.items_removed, true],
    ["comentários removidos", ctx.comments_removed, true],
    ["bloqueadas pelo antivírus", ctx.items_blocked, true],
    ["denúncias confirmadas contra", ctx.reports_confirmed_against, true],
  ];
  const active = ctx.sanctions.find((s) => s.active);
  const past = ctx.sanctions.filter((s) => !s.active);

  return (
    <div className="px-4 pb-4 text-[.84rem]">
      <p className="text-[.76rem] text-stone-light">
        Conta criada em {formatDateTime(ctx.joined_at)}
        {ctx.is_admin ? " · admin" : ""}
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 min-[700px]:grid-cols-3">
        {stats.map(([label, n, bad]) => (
          <li key={label}>
            <strong className={`font-mono ${bad && n > 0 ? "text-red-deep" : ""}`}>{n}</strong> <span className="text-stone">{label}</span>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-[.76rem] font-semibold uppercase tracking-wide text-stone">Punição atual</p>
      {active ? (
        <div className={`mt-1 rounded-lg border p-3 ${active.kind === "ban" ? "border-red/40 bg-red-mist" : "border-gold/50 bg-gold-mist"}`}>
          <SanctionLine s={active} />
          <button
            type="button"
            onClick={() => {
              setLiftNote("");
              setLifting(active);
            }}
            className="btn btn-ghost mt-2"
          >
            <Undo2 size={14} /> Retirar punição
          </button>
        </div>
      ) : (
        <p className="mt-1 text-stone">Nenhuma — a conta está em dia.</p>
      )}

      {past.length > 0 && (
        <>
          <p className="mt-3 text-[.76rem] font-semibold uppercase tracking-wide text-stone">Punições anteriores</p>
          <ul className="mt-1 flex flex-col gap-2">
            {past.map((s) => (
              <li key={s.id} className="rounded-lg border border-rule p-2.5">
                <SanctionLine s={s} />
              </li>
            ))}
          </ul>
        </>
      )}

      <ConfirmDialog
        open={lifting !== null}
        title="Retirar a punição?"
        tone="primary"
        message={
          <>
            <p>A conta volta ao normal na hora e a pessoa recebe um aviso.</p>
            <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
              Observação (opcional, vai para a pessoa e para o histórico)
              <textarea value={liftNote} onChange={(e) => setLiftNote(e.target.value)} rows={2} maxLength={1000} className="field resize-y" />
            </label>
          </>
        }
        confirmLabel="Retirar punição"
        busyLabel="Aguarde…"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          const res = await adminApi.liftSanction(lifting!.id, liftNote);
          setBusy(false);
          showToast(res.ok ? "Punição retirada. A pessoa foi avisada." : res.error);
          setLifting(null);
          setVersion((v) => v + 1);
          if (res.ok) onChanged?.();
        }}
        onCancel={() => setLifting(null)}
      />
    </div>
  );
}

function SanctionLine({ s }: { s: Sanction }) {
  const Icon = s.kind === "ban" ? Ban : Clock;
  return (
    <div>
      <p className="flex flex-wrap items-center gap-1.5 font-medium">
        <Icon size={14} className={s.kind === "ban" ? "text-red-deep" : "text-gold-deep"} />
        {KIND_LABEL[s.kind]}
        <span className="font-normal text-stone">
          · {formatDateTime(s.starts_at)}
          {s.ends_at ? ` até ${formatDateTime(s.ends_at)}` : " · sem prazo"}
          {s.created_by_name ? ` · por ${s.created_by_name}` : ""}
        </span>
      </p>
      {s.target_title && <p className="text-[.8rem] text-stone">Por “{s.target_title}”</p>}
      {s.reasons.length > 0 && <p className="text-[.8rem] text-stone">Motivos: {s.reasons.map(reasonLabel).join(", ")}</p>}
      <p className="mt-0.5 whitespace-pre-wrap text-[.82rem]">{s.note}</p>
      {s.lifted_at && (
        <p className="mt-0.5 text-[.78rem] text-green-deep">
          Retirada em {formatDateTime(s.lifted_at)}
          {s.lift_note ? ` — ${s.lift_note}` : ""}
        </p>
      )}
      {!s.active && !s.lifted_at && s.ends_at && <p className="mt-0.5 text-[.78rem] text-stone-light">Cumprida</p>}
    </div>
  );
}
