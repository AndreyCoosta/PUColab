"use client";

import { useEffect, useRef } from "react";
import { TriangleAlert } from "lucide-react";

type Props = {
  open: boolean;
  title: string;
  /** Texto principal; pode ter várias linhas (uma por parágrafo). */
  message: React.ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  /** Ação em andamento: os botões travam e a janela não fecha. */
  busy?: boolean;
  /** Cor do botão de confirmar: vermelho (padrão, ações destrutivas) ou azul. */
  tone?: "danger" | "primary";
  /** Desativa o botão de confirmar (ex.: formulário incompleto). */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Janela de confirmação para ações destrutivas (apagar publicação e, depois, ações de admin).
 * O foco começa em "Cancelar", para um Enter apressado não apagar nada; Esc e clique fora cancelam.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  busyLabel,
  busy = false,
  tone = "danger",
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Foco no "Cancelar", trava a rolagem da página e devolve o foco ao fechar.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  // Tab fica preso dentro da janela (botões e campos do texto, se houver).
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const buttons = dialogRef.current.querySelectorAll<HTMLElement>(
      "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])",
    );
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
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onKeyDown={onKeyDown}
        className="w-full max-w-[440px] animate-fade-up rounded-2xl border border-rule bg-surface px-6 pb-5 pt-6 shadow-card"
      >
        <div className="flex gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-mist text-red-deep">
            <TriangleAlert size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-[1.15rem] font-semibold">
              {title}
            </h2>
            <div id="confirm-message" className="mt-1.5 space-y-1.5 text-[.9rem] leading-relaxed text-stone">
              {message}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="btn btn-ghost justify-center disabled:opacity-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={`btn justify-center disabled:opacity-60 ${tone === "danger" ? "bg-red text-white hover:bg-red/90" : "btn-primary"}`}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
