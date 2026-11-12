"use client";

import { useEffect, useRef, useState } from "react";
import { CircleCheck, Flag, X } from "lucide-react";
import { useStore } from "@/store/useStore";
import { createClient } from "@/lib/supabase/client";
import { REPORT_DETAILS_MAX, REPORT_REASONS, reportProblem, type ReportReason, type ReportTarget } from "@/lib/reports";

type Props = {
  /** O que está sendo denunciado; null = janela fechada. */
  target: ReportTarget | null;
  onClose: () => void;
};

/**
 * Janela de denúncia: motivo (obrigatório) e detalhes (opcionais; obrigatórios em "Outro").
 * Depois de enviar, a própria janela mostra a confirmação.
 */
export default function ReportDialog({ target, onClose }: Props) {
  const report = useStore((s) => s.report);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sentReason, setSentReason] = useState<ReportReason | null>(null);
  /** Motivos já absolvidos pela moderação para este conteúdo: não podem ser usados de novo. */
  const [absolved, setAbsolved] = useState<string[]>([]);

  useEffect(() => {
    if (!target) return;
    let alive = true;
    createClient()
      .rpc("report_absolved_reasons", { p_target_type: target.type, p_id: target.id })
      .then(({ data }) => {
        if (alive && Array.isArray(data)) setAbsolved(data as string[]);
      });
    return () => {
      alive = false;
    };
  }, [target]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = target !== null;

  // Trava a rolagem da página e devolve o foco ao fechar. (Quem usa a janela passa uma `key`
  // por alvo, então ela sempre abre limpa.)
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, sending, onClose]);

  if (!target) return null;
  const what = target.type === "item" ? "publicação" : "comentário";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || !target) return;
    const problem = reportProblem(reason, details);
    if (problem) return setError(problem);
    setSending(true);
    setError("");
    const res = await report(target, reason!, details);
    setSending(false);
    if (!res.ok) return setError(res.error);
    setSentReason(reason);
  }

  return (
    <div
      className="fixed inset-0 z-400 flex items-center justify-center bg-[rgba(10,12,16,.55)] px-4 py-6"
      onMouseDown={(e) => e.target === e.currentTarget && !sending && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        tabIndex={-1}
        className="flex max-h-full w-full max-w-[480px] animate-fade-up flex-col overflow-hidden rounded-2xl border border-rule bg-surface shadow-card outline-none"
      >
        {sentReason ? (
          <div role="status" className="px-6 pb-6 pt-7 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-green-mist text-green-deep">
              <CircleCheck size={26} />
            </span>
            <h2 id="report-title" className="mt-3 text-[1.2rem] font-semibold">
              Denúncia enviada
            </h2>
            <p className="mt-1.5 text-[.9rem] leading-relaxed text-stone">
              Obrigado por avisar. A equipe de moderação vai analisar este {what}. Quem publicou não fica sabendo quem
              denunciou.
            </p>
            {sentReason === "autolesao" && (
              <p className="mt-3 rounded-xl bg-blue-mist px-4 py-3 text-left text-[.86rem] leading-relaxed text-blue-deep">
                Se alguém estiver em risco agora, ligue <strong>188</strong> (CVV, 24 horas, gratuito) ou <strong>192</strong>{" "}
                (SAMU).
              </p>
            )}
            <button type="button" onClick={onClose} className="btn btn-primary mt-5 w-full justify-center">
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
            <div className="flex items-start gap-3 border-b border-rule px-5 pb-3.5 pt-5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-mist text-red-deep">
                <Flag size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="report-title" className="text-[1.15rem] font-semibold">
                  Denunciar {what}
                </h2>
                <p className="text-[.85rem] text-stone">Por que você está denunciando?</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={sending}
                aria-label="Fechar"
                className="-mr-1.5 rounded-md p-1 text-stone hover:bg-paper disabled:opacity-40"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto px-5 py-4">
              <fieldset>
                <legend className="sr-only">Motivo</legend>
                <div className="flex flex-col gap-1.5">
                  {REPORT_REASONS.map((r) => {
                    const checked = reason === r.value;
                    const blocked = absolved.includes(r.value);
                    return (
                      <label
                        key={r.value}
                        className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                          blocked ? "cursor-not-allowed border-rule opacity-55" : checked ? "cursor-pointer border-blue bg-blue-mist" : "cursor-pointer border-rule hover:bg-paper"
                        }`}
                      >
                        <input
                          type="radio"
                          name="reason"
                          value={r.value}
                          checked={checked}
                          disabled={blocked}
                          onChange={() => {
                            setReason(r.value);
                            setError("");
                          }}
                          className="mt-1 accent-[var(--color-blue)]"
                        />
                        <span className="min-w-0">
                          <span className="block text-[.9rem] font-medium">{r.label}</span>
                          <span className="block text-[.78rem] leading-snug text-stone">
                            {blocked ? "Já analisado pela moderação para este conteúdo." : r.hint}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <label className="mt-4 flex flex-col gap-1.5 text-[.82rem] font-medium text-stone">
                <span>
                  Detalhes{" "}
                  <span className="font-normal text-stone-light">{reason === "outro" ? "(obrigatório)" : "(opcional)"}</span>
                </span>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  rows={3}
                  maxLength={REPORT_DETAILS_MAX}
                  placeholder="Conte o que aconteceu, se quiser ajudar a moderação"
                  className="field resize-y"
                />
                <span className="self-end text-[.74rem] font-normal text-stone-light">
                  {details.length}/{REPORT_DETAILS_MAX}
                </span>
              </label>
            </div>

            <div className="border-t border-rule px-5 pb-5 pt-3.5">
              {error && <p className="mb-2.5 text-[.84rem] text-red-deep">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={onClose} disabled={sending} className="btn btn-ghost justify-center disabled:opacity-50">
                  Cancelar
                </button>
                <button type="submit" disabled={sending} className="btn justify-center bg-red text-white hover:bg-red/90 disabled:opacity-70">
                  {sending ? "Enviando…" : "Enviar denúncia"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
