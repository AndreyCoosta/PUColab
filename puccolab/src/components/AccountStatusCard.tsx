"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Clock, Info, X } from "lucide-react";
import { formatDateTime, formatRemaining, isActive, isPermanentBan, type AccountStatus } from "@/lib/account";
import { reasonLabel } from "@/lib/reports";
import { useStore } from "@/store/useStore";
import AppealBox, { AppealStatusLine } from "@/components/AppealBox";

/**
 * Situação da conta punida: suspensão (com temporizador até acabar) ou banimento.
 * Mostra null quando a conta está normal. `compact`: versão curta para o menu da conta (só a mensagem),
 * com um botão "i" no canto que abre os detalhes numa janela no meio da tela.
 */
export default function AccountStatusCard({ compact = false }: { compact?: boolean }) {
  const account = useStore((s) => s.account);
  const refreshAccount = useStore((s) => s.refreshAccount);
  const [now, setNow] = useState(() => Date.now());

  const ticking = account?.kind === "suspension";
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  // A suspensão acabou: confirma no banco e a tela volta ao normal.
  const expired = account?.kind === "suspension" && !isActive(account, now);
  useEffect(() => {
    if (expired) void refreshAccount();
  }, [expired, refreshAccount]);

  if (!isActive(account, now)) return null;
  return account.kind === "suspension" ? (
    <Suspension account={account} now={now} compact={compact} />
  ) : (
    <Banned account={account} compact={compact} />
  );
}

function Suspension({ account, now, compact }: { account: AccountStatus; now: number; compact: boolean }) {
  return (
    <section className={`relative rounded-xl border border-gold/50 bg-gold-mist ${compact ? "p-3" : "p-5"}`} aria-live="polite">
      {compact && <InfoButton account={account} />}
      <p className="flex items-center gap-2 pr-6 font-semibold text-gold-deep">
        <Clock size={compact ? 15 : 18} /> Conta suspensa
      </p>
      <p className={`mt-1 text-ink ${compact ? "text-[.8rem]" : "text-[.9rem]"}`}>
        Até a suspensão acabar você <strong>só pode votar</strong>. Publicar, comentar e denunciar voltam sozinhos quando o tempo
        terminar.
      </p>
      <p className={`mt-2 font-mono font-semibold tabular-nums text-gold-deep ${compact ? "text-[1rem]" : "text-[1.6rem]"}`} role="timer">
        {formatRemaining(account.ends_at!, now)}
      </p>
      <p className="text-[.76rem] text-stone">Termina em {formatDateTime(account.ends_at!)}</p>
      <Appeal account={account} compact={compact} what="suspensão da conta" />
      {!compact && <Details account={account} />}
    </section>
  );
}

function Banned({ account, compact }: { account: AccountStatus; compact: boolean }) {
  const permanent = isPermanentBan(account);
  const pending = account.appeal?.status === "pending";
  return (
    <section className={`relative rounded-xl border border-red/40 bg-red-mist ${compact ? "p-3" : "p-5"}`}>
      {compact && <InfoButton account={account} />}
      <p className="flex items-center gap-2 pr-6 font-semibold text-red-deep">
        <Ban size={compact ? 15 : 18} /> {permanent ? "Conta banida definitivamente" : "Conta banida"}
      </p>
      <p className={`mt-1 text-ink ${compact ? "text-[.8rem]" : "text-[.9rem]"}`}>
        {permanent
          ? "O apelo foi negado e o banimento foi mantido. "
          : pending
            ? "A moderação está analisando o seu apelo. "
            : "Sua conta foi banida pela moderação. "}
        Você <strong>ainda pode ver e baixar</strong> o material da plataforma, mas não pode publicar, comentar, votar nem
        denunciar.
      </p>
      <Appeal account={account} compact={compact} what="banimento da conta" />
      {!compact && <Details account={account} />}
    </section>
  );
}

/**
 * Apelo da punição. No menu (compact), só a situação, sem botão; na janela do "i" e em /conta,
 * o botão "Fazer apelo" (quando ainda não apelou) ou a situação com a resposta.
 */
function Appeal({ account, compact, what }: { account: AccountStatus; compact: boolean; what: string }) {
  const refreshAccount = useStore((s) => s.refreshAccount);
  if (compact) return account.appeal ? <AppealStatusLine appeal={account.appeal} /> : null;
  return (
    <AppealBox
      target="sanction"
      id={account.id}
      decisionAt={account.starts_at}
      appeal={account.appeal ?? null}
      what={what}
      onSent={() => void refreshAccount()}
    />
  );
}

/** Botão "i" do card curto: abre os detalhes da punição numa janela no meio da tela. */
function InfoButton({ account }: { account: AccountStatus }) {
  const [open, setOpen] = useState(false);
  const label = account.kind === "ban" ? "Detalhes do banimento" : "Detalhes da suspensão";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Captura: o Esc fecha só a janela, não o menu da conta junto.
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className={`absolute right-2 top-2 flex size-6 items-center justify-center rounded-full hover:bg-surface/60 ${
          account.kind === "ban" ? "text-red-deep" : "text-gold-deep"
        }`}
      >
        <Info size={15} />
      </button>
      {open &&
        createPortal(
          // data-account-info: o menu da conta não fecha com cliques aqui dentro.
          <div
            data-account-info
            className="fixed inset-0 z-400 flex items-center justify-center bg-[rgba(10,12,16,.55)] px-4"
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={label}
              className="relative max-h-[85vh] w-full max-w-120 animate-fade-up overflow-y-auto rounded-2xl bg-surface shadow-card"
            >
              <AccountStatusCard />
              <button
                type="button"
                autoFocus
                onClick={() => setOpen(false)}
                aria-label="Fechar"
                className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-full text-stone hover:bg-surface/60 hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function Details({ account }: { account: AccountStatus }) {
  return (
    <dl className="mt-4 space-y-2 border-t border-rule pt-3 text-[.86rem]">
      {account.target_title && (
        <div>
          <dt className="text-[.76rem] font-medium text-stone">Publicação relacionada</dt>
          <dd>“{account.target_title}”</dd>
        </div>
      )}
      {account.reasons.length > 0 && (
        <div>
          <dt className="text-[.76rem] font-medium text-stone">Motivos</dt>
          <dd>{account.reasons.map(reasonLabel).join(", ")}</dd>
        </div>
      )}
      <div>
        <dt className="text-[.76rem] font-medium text-stone">Justificativa da moderação</dt>
        <dd className="whitespace-pre-wrap">{account.note}</dd>
      </div>
      <div>
        <dt className="text-[.76rem] font-medium text-stone">Desde</dt>
        <dd>{formatDateTime(account.starts_at)}</dd>
      </div>
    </dl>
  );
}
