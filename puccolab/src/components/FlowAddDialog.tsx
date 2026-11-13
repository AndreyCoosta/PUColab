"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Extra } from "@/lib/plan";
import type { Subject } from "@/lib/types";
import ComboField from "@/components/ComboField";

type Props = {
  /** Disciplinas do site que ainda não estão no fluxograma. */
  subjects: Subject[];
  /** A disciplina escolhida, já com os créditos oficiais (0 quando não se sabe). */
  onAdd: (found: Omit<Extra, "period">) => void;
  onClose: () => void;
};

/**
 * Janela para pôr no fluxograma uma disciplina de fora do currículo do curso: uma das que o
 * site já tem (de outro curso, por exemplo) ou qualquer outra, pelo nome. O site não conhece
 * os pré-requisitos dela, então ela entra solta; os créditos vêm da ementa oficial.
 */
export default function FlowAddDialog({ subjects, onAdd, onClose }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  // Abre com o foco no primeiro campo e devolve o foco ao fechar; Esc fecha.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault(); // não fecha também o painel da disciplina
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const typed = text.trim();
    if (typed.length < 3) return setError("Escolha uma disciplina da lista ou digite o nome dela.");
    const upper = typed.toUpperCase();
    const known = subjects.find((s) => s.code === upper || `${s.code} · ${s.name}`.toUpperCase() === upper);
    // "ABC1234 Nome da disciplina": aproveita o código digitado.
    const coded = /^([A-Za-z]{3}\d{4})\s*[·\-–:]?\s*(.{3,})$/.exec(typed);
    const code = known?.code ?? (coded ? coded[1].toUpperCase() : "");
    const name = known?.name ?? (coded ? coded[2] : typed).slice(0, 120);
    // Os créditos são os da ementa oficial da PUC-Rio; sem código (ou sem resposta), fica sem.
    let credits = 0;
    if (code) {
      setBusy(true);
      try {
        const res = await fetch(`/api/creditos/${code}`);
        const body = (await res.json()) as { credits?: number | null };
        if (typeof body.credits === "number") credits = body.credits;
      } catch {
        // sem conexão: entra sem créditos
      }
      setBusy(false);
    }
    onAdd({ code, name, credits });
  }

  // Tab fica preso dentro da janela.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-300 flex items-start justify-center overflow-y-auto bg-[rgba(10,12,16,.55)] px-4 py-[8vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="flow-add-title"
        onKeyDown={onKeyDown}
        className="w-full max-w-[480px] animate-fade-up rounded-2xl border border-rule bg-surface px-[22px] pb-6 pt-5 shadow-card"
      >
        <div className="mb-1 flex items-start gap-2">
          <h2 id="flow-add-title" className="min-w-0 flex-1 text-[1.2rem] font-semibold">
            Adicionar disciplina
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-1.5 rounded-md p-1 text-stone hover:bg-paper">
            <X size={18} />
          </button>
        </div>
        <p className="mb-4 text-[.88rem] text-stone">
          Para disciplinas de fora do currículo do seu curso. Ela entra no período em que você está, com os créditos oficiais da PUC-Rio e sem pré-requisitos; depois é só arrastar para o período que quiser.
        </p>

        <form onSubmit={submit} noValidate className="grid gap-4">
          <ComboField
            label="Disciplina (escolha ou digite o nome)"
            value={text}
            onChange={(v) => {
              setText(v);
              setError("");
            }}
            options={subjects.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))}
            allowCustom
            maxLength={130}
          />
          {error && (
            <p role="alert" className="text-[.85rem] text-red-deep">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-ghost">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="btn btn-primary min-w-[110px] justify-center disabled:opacity-70">
              {busy ? "Buscando…" : "Adicionar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
