"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import type { Subject } from "@/lib/types";
import { PERIOD_OPTIONS } from "@/lib/courses";
import { groupByPeriod } from "@/lib/completed";
import SubjectPicker from "@/components/SubjectPicker";
import { EmptyState } from "@/components/ItemParts";

/** Valor do <select> de período: "" é "sem período". */
const toPeriod = (v: string) => (v ? Number(v) : null);

function PeriodSelect({ value, onChange, label }: { value: number | null; onChange: (p: number | null) => void; label: string }) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(toPeriod(e.target.value))}
      className="field w-auto shrink-0 py-1.5 text-[.85rem]"
    >
      <option value="">Sem período</option>
      {PERIOD_OPTIONS.map((p) => (
        <option key={p.value} value={p.value}>
          {p.label}
        </option>
      ))}
    </select>
  );
}

/**
 * "Matérias já cursadas": as disciplinas que a pessoa já fez, por período, para voltar ao conteúdo
 * delas. Adiciona pela busca; o período de cada uma pode ser trocado na própria linha.
 */
export default function CompletedView() {
  const user = useStore((s) => s.user);
  const counts = useStore((s) => s.counts);
  const completed = useStore((s) => s.completed);
  const { markCompleted, unmarkCompleted, setCompletedPeriod } = useStore();
  const subjects = useAllSubjects();
  const showToast = useUI((s) => s.showToast);
  const [picked, setPicked] = useState<Subject | null>(null);
  const [period, setPeriod] = useState<number | null>(null);

  if (!user) {
    return (
      <>
        <h1 className="mb-4 text-[1.75rem] font-normal tracking-[-.01em]">Matérias já cursadas</h1>
        <EmptyState title="Entre na sua conta para guardar as matérias que você já cursou." />
        <p className="mt-3 text-center text-[.9rem]">
          <Link href="/login?next=%2Fcursadas" className="font-medium text-blue-deep underline">
            Entrar
          </Link>
        </p>
      </>
    );
  }

  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const groups = groupByPeriod(completed);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) return;
    const res = await markCompleted(picked.code, period);
    if (!res.ok) return showToast(res.error);
    showToast(`${picked.code} marcada como cursada.`);
    setPicked(null);
  }

  async function remove(code: string) {
    const res = await unmarkCompleted(code);
    showToast(res.ok ? `${code} saiu das cursadas.` : res.error);
  }

  async function changePeriod(code: string, p: number | null) {
    const res = await setCompletedPeriod(code, p);
    if (!res.ok) showToast(res.error);
  }

  return (
    <>
      <div className="mb-1.5">
        <h1 className="text-[1.75rem] font-normal tracking-[-.01em]">Matérias já cursadas</h1>
        <p className="mt-1 text-[.9rem] text-stone">
          As disciplinas que você já fez, por período. Volte ao conteúdo delas ou ajude quem está cursando agora.
        </p>
      </div>

      <form onSubmit={add} className="mt-4 rounded-xl border border-rule bg-surface p-4">
        <p className="mb-2 text-[.82rem] font-medium text-stone">Adicionar matéria</p>
        <div className="flex flex-wrap items-center gap-2">
          {picked ? (
            <span className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-blue-mist px-3 py-2 text-[.9rem] text-blue-deep">
              <span className="font-mono text-[.8rem] font-semibold">{picked.code}</span>
              <span className="min-w-0 truncate">{picked.name}</span>
              <button type="button" onClick={() => setPicked(null)} aria-label="Trocar matéria" className="ml-auto shrink-0 rounded p-0.5 hover:bg-surface">
                <X size={14} />
              </button>
            </span>
          ) : (
            <SubjectPicker onPick={setPicked} exclude={completed.map((c) => c.code)} aria-label="Matéria cursada" />
          )}
          <PeriodSelect value={period} onChange={setPeriod} label="Período em que cursou" />
          <button type="submit" disabled={!picked} className="btn btn-primary shrink-0">
            Adicionar
          </button>
        </div>
      </form>

      {groups.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="Nenhuma matéria cursada ainda." sub="Busque acima as disciplinas que você já fez." />
        </div>
      ) : (
        groups.map(({ period: p, codes }) => (
          <section key={p ?? "sem"} className="mt-5" aria-labelledby={`periodo-${p ?? "sem"}`}>
            <h2 id={`periodo-${p ?? "sem"}`} className="eyebrow mb-2">
              {p == null ? "Sem período" : (PERIOD_OPTIONS[p - 1]?.label ?? `${p}º período`)} · {codes.length}
            </h2>
            <ul className="divide-y divide-rule overflow-hidden rounded-xl border border-rule bg-surface">
              {codes.map((code) => {
                const s = byCode.get(code);
                const count = (counts[code]?.materials ?? 0) + (counts[code]?.posts ?? 0);
                return (
                  <li key={code} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                    <Link href={`/materias/${code}`} className="group flex min-w-0 flex-1 items-baseline gap-2.5">
                      <span className="shrink-0 font-mono text-[.82rem] font-semibold text-blue-deep">{code}</span>
                      <span className="min-w-0 truncate group-hover:underline">{s?.name ?? code}</span>
                      <span className="shrink-0 text-[.76rem] text-stone-light">
                        {count} {count === 1 ? "publicação" : "publicações"}
                      </span>
                    </Link>
                    <PeriodSelect value={p} onChange={(np) => changePeriod(code, np)} label={`Período de ${code}`} />
                    <button
                      type="button"
                      onClick={() => remove(code)}
                      aria-label={`Tirar ${code} das cursadas`}
                      title="Tirar das cursadas"
                      className="shrink-0 rounded-lg p-1.5 text-stone hover:bg-paper hover:text-ink"
                    >
                      <X size={16} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
