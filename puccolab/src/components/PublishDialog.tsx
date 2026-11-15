"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, ChevronLeft, X } from "lucide-react";
import { useStore } from "@/store/useStore";
import { blockedMessage } from "@/lib/account";
import { useUI, type PublishStep } from "@/store/useUI";
import PublishForm from "@/components/PublishForm";
import ConfirmDialog from "@/components/ConfirmDialog";

type PublishKind = Exclude<PublishStep, "choose">;

const OPTIONS: { kind: PublishKind; title: string; text: string; examples: string }[] = [
  {
    kind: "material",
    title: "Enviar material",
    text: "Compartilhe um arquivo que ajuda a estudar a matéria.",
    examples: "Resumos, provas antigas, listas resolvidas, slides e anotações de aula.",
  },
  {
    kind: "forum",
    title: "Criar fórum",
    text: "Abra uma conversa com a turma da matéria.",
    examples: "Dúvidas sobre exercícios, discussões, avisos e indicações de recursos.",
  },
];

/**
 * Overlay de publicação, aberto pelo botão Publicar sobre a página atual:
 * primeiro a escolha entre material e fórum, depois o formulário do tipo escolhido.
 */
export default function PublishDialog() {
  const { publish, publishBusy, openPublish, closePublish } = useUI();
  const user = useStore((s) => s.user);
  const blocked = useStore((s) => blockedMessage(s.account, "publish"));
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  // Descartar o rascunho pede confirmação na janela do site (no lugar do aviso do navegador).
  // `discardThen`: o que fazer depois de confirmar (fechar ou voltar para a escolha do tipo).
  const [discardThen, setDiscardThen] = useState<(() => void) | null>(null);
  const confirming = useRef(false);
  useEffect(() => {
    confirming.current = discardThen !== null;
  }, [discardThen]);
  /** Roda `action` já, ou depois da confirmação se há algo escrito. */
  function afterDiscard(action: () => void) {
    const { publishBusy: busy, publishDirty: dirty } = useUI.getState();
    if (busy) return;
    if (dirty) return setDiscardThen(() => action);
    action();
  }

  // Ao abrir: guarda o elemento com foco (o botão Publicar) e põe o foco no overlay.
  // Ao fechar: devolve o foco para onde estava.
  const isOpen = publish !== null;
  useEffect(() => {
    if (!isOpen) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => returnFocus.current?.focus();
  }, [isOpen]);

  function requestClose() {
    afterDiscard(closePublish); // não fecha no meio do envio; com rascunho, confirma antes
  }

  // Esc ouvido na página inteira: ao trocar de etapa, o botão que tinha o foco some
  // e o foco cairia fora do overlay, onde o Esc não chegaria.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // Esc com a confirmação aberta fecha só ela; Esc já tratado (lista de busca aberta) não fecha.
      if (e.key !== "Escape" || e.defaultPrevented || confirming.current) return;
      const { publishBusy: busy, publishDirty: dirty, closePublish: close } = useUI.getState();
      if (busy) return;
      if (dirty) return setDiscardThen(() => close);
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen]);

  // Ao voltar para a escolha do tipo, o foco volta para o overlay (o formulário foca o título sozinho).
  useEffect(() => {
    if (publish === "choose") dialogRef.current?.focus();
  }, [publish]);

  function back() {
    afterDiscard(() => openPublish("choose"));
  }

  // Tab fica preso dentro do overlay.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!publish) return null;

  const option = OPTIONS.find((o) => o.kind === publish);
  const title = option ? option.title : "O que você quer publicar?";

  return (
    <div
      className="fixed inset-0 z-300 flex items-start justify-center overflow-y-auto bg-[rgba(10,12,16,.55)] px-4 py-[6vh]"
      // mousedown no fundo (e não click): arrastar a seleção de um campo para fora não fecha
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`w-full rounded-2xl border border-rule bg-surface shadow-card outline-none ${
          // a escolha do tipo é maior que o formulário
          option ? "max-w-[520px] px-[22px] pb-6 pt-5" : "max-w-[640px] px-7 pb-8 pt-6"
        }`}
      >
        <div className="mb-4 flex items-start gap-2">
          {option && (
            <button
              type="button"
              onClick={back}
              disabled={publishBusy}
              aria-label="Voltar para a escolha do tipo"
              className="-ml-1.5 mt-0.5 rounded-md p-1 text-stone hover:bg-paper disabled:opacity-40"
            >
              <ChevronLeft size={18} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h2 id="publish-title" className={`font-semibold ${option ? "text-[1.2rem]" : "text-[1.4rem]"}`}>
              {title}
            </h2>
            {option && <p className="mt-0.5 text-[.88rem] text-stone">{option.text}</p>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={publishBusy}
            aria-label="Fechar"
            className="-mr-1.5 rounded-md p-1 text-stone hover:bg-paper disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        {!user ? (
          <div>
            <p className="text-[.95rem]">Para publicar, entre na sua conta.</p>
            <Link href={`/login?next=${encodeURIComponent(pathname)}`} onClick={closePublish} className="btn btn-primary mt-4">
              Entrar ou criar conta
            </Link>
          </div>
        ) : blocked ? (
          <p className="rounded-xl bg-gold-mist px-4 py-3 text-[.92rem] text-ink">{blocked}</p>
        ) : option ? (
          // key: formulário limpo ao trocar de tipo
          <PublishForm key={option.kind} kind={option.kind} />
        ) : (
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            {OPTIONS.map((o) => (
              <button
                key={o.kind}
                type="button"
                onClick={() => openPublish(o.kind)}
                className="group flex flex-col rounded-xl border border-rule bg-surface min-h-[170px] px-5 py-5 text-left hover:border-blue focus-visible:border-blue"
              >
                <span className="flex items-center justify-between text-[1.15rem] font-semibold group-hover:text-blue-deep">
                  {o.title}
                  <ArrowRight size={17} className="text-stone transition-transform group-hover:translate-x-0.5 group-hover:text-blue-deep" />
                </span>
                <span className="mt-2 text-[.95rem]">{o.text}</span>
                <span className="mt-2.5 text-[.86rem] text-stone">{o.examples}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={discardThen !== null}
        title="Descartar o que você escreveu?"
        message={<p>O título, o texto e o arquivo que você preencheu vão ser perdidos.</p>}
        confirmLabel="Descartar"
        onConfirm={() => {
          const go = discardThen;
          setDiscardThen(null);
          go?.();
        }}
        onCancel={() => setDiscardThen(null)}
      />
    </div>
  );
}
