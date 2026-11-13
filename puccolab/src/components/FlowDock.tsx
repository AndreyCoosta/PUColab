"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Trash2, X } from "lucide-react";
import { usePlan } from "@/store/usePlan";
import { dependentsOf, dropTargets, explain, move, removeExtra, setDone, unpin, type Curriculum, type FlowNode, type PlanState, type Schedule } from "@/lib/plan";
import Checkbox from "@/components/Checkbox";

type Props = {
  curriculum: Curriculum;
  plan: PlanState;
  schedule: Schedule;
  id: string;
  /** Aberto pelo teclado: o painel recebe o foco. */
  focusOnOpen: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
};

/**
 * Painel da disciplina selecionada, preso ao rodapé da página: marcar como cursada, escolher
 * o período (os que não respeitam os pré-requisitos ficam riscados e dizem o motivo) e ver o
 * que ela exige e o que libera. É também o jeito de mover disciplinas no celular e pelo teclado.
 */
export default function FlowDock({ curriculum, plan, schedule: s, id, focusOnOpen, onClose, onSelect }: Props) {
  const change = usePlan((st) => st.change);
  const ref = useRef<HTMLElement>(null);
  // Motivo do último período recusado em que a pessoa tocou.
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    if (focusOnOpen) ref.current?.focus();
  }, [focusOnOpen, id]);

  const byId = new Map(curriculum.nodes.map((n) => [n.id, n]));
  const node = byId.get(id);
  if (!node) return null;

  const done = s.done.has(id);
  const at = s.at[id];
  const targets = dropTargets(curriculum, plan, id);
  const periods = Object.keys(targets).map(Number);
  const why = node.extra ? "Disciplina de fora do currículo do curso, adicionada por você." : explain(curriculum, plan, s, id);
  // Só disciplina com código da PUC tem página de materiais no site.
  const hasPage = !node.group && /^[A-Z]{3}\d{4}$/.test(node.code);
  const pre = node.pre.map((p) => byId.get(p)!);
  const co = node.co.map((c) => byId.get(c)!);
  const unlocks = dependentsOf(curriculum, id);

  const status = done
    ? "cursada"
    : at == null
      ? "sem período possível"
      : at === plan.current
        ? "cursando agora"
        : at > plan.until
          ? `fica para o ${at}º período, que ainda não foi criado`
          : `planejada para o ${at}º período`;

  function choose(period: number) {
    const reason = targets[period];
    if (reason) return setRefused(reason);
    setRefused(null);
    change((cur, p) => move(cur, p, id, period));
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-60 flex justify-center px-3 pb-3 min-[761px]:left-[var(--sidebar-w)] min-[761px]:px-8 min-[761px]:pb-5">
      <section
        ref={ref}
        tabIndex={-1}
        aria-label={`Disciplina selecionada: ${node.name}`}
        className="pointer-events-auto max-h-[70dvh] w-full max-w-[860px] animate-fade-up overflow-y-auto rounded-2xl border border-rule bg-surface px-4 pb-4 pt-3.5 shadow-card outline-none"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[.78rem] text-stone">
              <span className="code-tag">{node.code || "Extra"}</span>
              <span>
                {node.credits} créditos · {status}
              </span>
            </p>
            <h2 className="mt-1.5 text-[1.05rem] font-semibold leading-snug">{node.name}</h2>
            {(why || node.group) && (
              <p className="mt-0.5 text-[.8rem] text-stone">
                {node.group && "Você escolhe a disciplina deste grupo na matrícula. "}
                {why}
              </p>
            )}
          </div>
          {hasPage && (
            <Link href={`/materias/${node.code}`} className="mt-0.5 hidden shrink-0 items-center gap-1 text-[.8rem] font-medium text-blue-deep hover:underline sm:inline-flex">
              Materiais e fóruns <ArrowUpRight size={14} />
            </Link>
          )}
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-1.5 -mt-0.5 shrink-0 rounded-md p-1 text-stone hover:bg-paper">
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 grid gap-x-7 gap-y-3.5 border-t border-rule pt-3 sm:grid-cols-2">
          <div>
            <Checkbox label="Já cursei" checked={done} onChange={(v) => change((cur, p) => setDone(cur, p, id, v))} />
            <p id="flow-dock-periods" className="mb-1.5 mt-3 text-[.76rem] font-medium text-stone">
              {done ? "Ou planejar para o período" : "Cursar no período"}
            </p>
            <div role="group" aria-labelledby="flow-dock-periods" className="flex flex-wrap gap-1.5">
              {periods.map((p) => {
                const reason = targets[p];
                const here = !done && at === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => choose(p)}
                    aria-pressed={here}
                    aria-disabled={!!reason}
                    aria-label={`${p}º período${reason ? `: ${reason}` : ""}`}
                    title={reason ?? undefined}
                    className={`h-8 min-w-9 rounded-lg px-2 text-[.82rem] font-medium tabular-nums ${
                      here ? "bg-blue text-white" : reason ? "cursor-not-allowed text-stone-light line-through" : "bg-chip hover:brightness-110"
                    }`}
                  >
                    {p}º
                  </button>
                );
              })}
              {plan.pins[id] != null && !done && (
                <button
                  type="button"
                  onClick={() => change((_, p) => unpin(p, id))}
                  title="Tira a escolha manual: a disciplina volta a ser encaixada sozinha"
                  className="h-8 rounded-lg border border-rule px-2.5 text-[.8rem] font-medium text-stone hover:border-stone-light hover:text-ink"
                >
                  Automático
                </button>
              )}
            </div>
            {refused && (
              <p role="status" className="mt-2 text-[.78rem] text-red-deep">
                {refused}
              </p>
            )}
          </div>

          <div className="grid content-start gap-2.5">
            {pre.length > 0 && <Relation title="Precisa de" nodes={pre} s={s} onSelect={onSelect} />}
            {co.length > 0 && <Relation title="Antes ou junto com" nodes={co} s={s} onSelect={onSelect} />}
            {node.minCredits > 0 && (
              <p className="text-[.8rem]">
                <span className="text-stone">Exige</span> {node.minCredits} créditos cursados
              </p>
            )}
            {unlocks.length > 0 && <Relation title="Libera" nodes={unlocks} s={s} onSelect={onSelect} />}
            {pre.length + co.length + unlocks.length === 0 && node.minCredits === 0 && !node.extra && (
              <p className="text-[.8rem] text-stone">Não tem pré-requisitos e nenhuma disciplina depende dela.</p>
            )}
            {node.extra && (
              <button
                type="button"
                onClick={() => {
                  change((_, p) => removeExtra(p, id));
                  onClose();
                }}
                className="inline-flex w-fit items-center gap-1.5 text-[.8rem] font-medium text-red-deep hover:underline"
              >
                <Trash2 size={14} /> Tirar do plano
              </button>
            )}
            {hasPage && (
              <Link href={`/materias/${node.code}`} className="inline-flex w-fit items-center gap-1 text-[.8rem] font-medium text-blue-deep hover:underline sm:hidden">
                Materiais e fóruns <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Uma linha de disciplinas relacionadas; tocar em uma leva a seleção para ela. */
function Relation({ title, nodes, s, onSelect }: { title: string; nodes: FlowNode[]; s: Schedule; onSelect: (id: string) => void }) {
  return (
    <div>
      <p className="mb-1 text-[.76rem] font-medium text-stone">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {nodes.map((n) => {
          const done = s.done.has(n.id);
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelect(n.id)}
              title={n.name}
              aria-label={`${n.name}, ${done ? "cursada" : s.at[n.id] != null ? `${s.at[n.id]}º período` : "sem período"}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-chip px-2 py-[3px] text-[.74rem] font-medium hover:brightness-110"
            >
              <span className={n.group ? "" : "font-mono"}>{n.group ? n.name : n.code}</span>
              {done ? <Check size={12} strokeWidth={3} className="text-green-deep" aria-hidden /> : <span className="text-stone">{s.at[n.id] != null ? `${s.at[n.id]}º` : "—"}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
