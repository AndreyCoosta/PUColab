"use client";

import { useEffect, useRef } from "react";
import { Save } from "lucide-react";

type Props = {
  open: boolean;
  /** Salvando: os botões travam. */
  busy?: boolean;
  /** O último salvamento falhou. */
  failed?: boolean;
  onSave: () => void;
  /** Texto do botão de salvar (visitante: "Entrar e salvar"). */
  saveLabel?: string;
  /** Texto do aviso. */
  message?: string;
  onDiscard: () => void;
  onCancel: () => void;
};

/**
 * Aviso de fluxograma não salvo, ao trocar de curso ou de página: salvar, descartar ou continuar
 * editando. O foco começa em "Salvar"; Esc e clique fora continuam editando.
 */
export default function UnsavedDialog({ open, busy = false, failed = false, onSave, saveLabel = "Salvar", message, onDiscard, onCancel }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    saveRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  // Tab fica preso entre os botões.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const buttons = dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled])");
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-400 flex items-center justify-center bg-[rgba(10,12,16,.55)] px-4"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="unsaved-title"
        aria-describedby="unsaved-message"
        onKeyDown={onKeyDown}
        className="w-full max-w-[460px] animate-fade-up rounded-2xl border border-rule bg-surface px-6 pb-5 pt-6 shadow-card"
      >
        <div className="flex gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold-mist text-gold-deep">
            <Save size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="unsaved-title" className="text-[1.15rem] font-semibold">
              Seu fluxograma não foi salvo
            </h2>
            <p id="unsaved-message" className="mt-1.5 text-[.9rem] leading-relaxed text-stone">
              {message ?? "Você fez mudanças que ainda não foram salvas. Quer salvar antes de sair?"}
            </p>
            {failed && (
              <p role="alert" className="mt-2 text-[.85rem] text-red-deep">
                Não foi possível salvar. Tente de novo ou descarte as mudanças.
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <button type="button" onClick={onCancel} disabled={busy} className="btn btn-ghost justify-center disabled:opacity-50 sm:mr-auto">
            Continuar editando
          </button>
          <button type="button" onClick={onDiscard} disabled={busy} className="btn btn-ghost justify-center text-red-deep disabled:opacity-50">
            Descartar
          </button>
          <button ref={saveRef} type="button" onClick={onSave} disabled={busy} className="btn btn-primary justify-center disabled:opacity-70">
            {busy ? "Salvando…" : saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
