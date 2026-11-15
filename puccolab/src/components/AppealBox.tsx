"use client";

import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { APPEAL_MAX, appealMessageError, appealsApi, type AppealTarget, type MyAppeal } from "@/lib/appeals";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";

type Props = {
  target: AppealTarget;
  /** Id do conteúdo (item/comment) ou da punição (sanction). */
  id: string;
  /** Quando a decisão foi tomada: um apelo vale só para a decisão de agora. */
  decisionAt: string;
  /** Na conta, o apelo já vem com a situação (my_account_status); no conteúdo, é buscado aqui. */
  appeal?: MyAppeal | null;
  /** "Do que" é o apelo, para o título da janela. */
  what: string;
  onSent?: () => void;
};

/**
 * Apelo de uma decisão da moderação: o botão "Fazer apelo" (abre a janela para explicar) ou a
 * situação do apelo já feito (em análise, aceito, negado + resposta). Um apelo por decisão.
 */
export default function AppealBox({ target, id, decisionAt, appeal, what, onSent }: Props) {
  const showToast = useUI((s) => s.showToast);
  const [fetched, setFetched] = useState<{ key: string; appeal: MyAppeal | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const key = `${target}:${id}:${decisionAt}:${version}`;

  useEffect(() => {
    if (target === "sanction") return;
    let alive = true;
    appealsApi.mineFor(target, id, decisionAt).then((res) => {
      if (alive) setFetched({ key, appeal: res.ok ? res.data : null });
    });
    return () => {
      alive = false;
    };
  }, [target, id, decisionAt, key]);

  const current = target === "sanction" ? (appeal ?? null) : fetched?.key === key ? fetched.appeal : undefined;
  if (current === undefined) return null; // carregando

  const error = appealMessageError(text);

  async function send() {
    setBusy(true);
    const res = await appealsApi.submit(target, id, text.trim());
    setBusy(false);
    if (!res.ok) return showToast(res.error);
    setOpen(false);
    setText("");
    showToast("Apelo enviado. A moderação vai rever a decisão e você recebe um aviso com a resposta.");
    setVersion((v) => v + 1);
    onSent?.();
  }

  if (current) return <AppealStatusLine appeal={current} />;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost mt-2 bg-surface">
        <Scale size={14} /> Fazer apelo
      </button>
      <ConfirmDialog
        open={open}
        title={`Apelar: ${what}`}
        tone="primary"
        message={
          <>
            <p>Explique por que a decisão deveria ser revista. Um admin vai ler e responder. Dá para apelar uma vez por decisão.</p>
            <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
              Seu apelo
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                maxLength={APPEAL_MAX}
                className="field resize-y"
                placeholder="Ex.: o material é meu, não é cópia de ninguém; o arquivo foi enviado por engano…"
              />
            </label>
            <p className="text-[.74rem] text-stone-light">
              {text.trim().length}/{APPEAL_MAX}
              {text && error ? ` · ${error}` : ""}
            </p>
          </>
        }
        confirmLabel="Enviar apelo"
        busyLabel="Enviando…"
        busy={busy}
        confirmDisabled={!!error}
        onConfirm={send}
        onCancel={() => !busy && setOpen(false)}
      />
    </>
  );
}

/** "Situação do apelo: Em análise" / aceito / negado, com a resposta da moderação. */
export function AppealStatusLine({ appeal }: { appeal: MyAppeal }) {
  const tone = appeal.status === "accepted" ? "text-green-deep" : appeal.status === "denied" ? "text-red-deep" : "text-gold-deep";
  return (
    <div className="mt-2 text-[.84rem]">
      <p className="flex items-center gap-1.5">
        <Scale size={14} className={tone} />
        Situação do apelo:{" "}
        <strong className={tone}>{appeal.status === "pending" ? "Em análise" : appeal.status === "accepted" ? "Aceito" : "Negado"}</strong>
      </p>
      {appeal.reply && <p className="mt-0.5 text-ink">Resposta da moderação: {appeal.reply}</p>}
    </div>
  );
}
