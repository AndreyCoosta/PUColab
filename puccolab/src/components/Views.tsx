"use client";

import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { groupByDept } from "@/lib/utils";
import ItemsView from "@/components/ItemsView";
import { EmptyState } from "@/components/ItemParts";

export function FeedView() {
  const items = useStore((s) => s.items);
  const searchQuery = useUI((s) => s.searchQuery);
  const searching = searchQuery.trim() !== "";

  return (
    <ItemsView
      title={searching ? `Resultados para "${searchQuery}"` : "O que a turma compartilhou"}
      items={items}
    />
  );
}

export function SubjectsDirectory() {
  const items = useStore((s) => s.items);
  const subjects = useAllSubjects();
  const closeMenu = useUI((s) => s.closeMenu);
  const { depts, order } = groupByDept(subjects);

  return (
    <>
      <div className="mb-1.5">
        <h1 className="text-[1.75rem] font-normal tracking-[-.01em]">Matérias</h1>
        <p className="mt-1 text-[.9rem] text-stone">Todas as disciplinas com materiais ou fóruns no PUColab.</p>
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
        {order.flatMap((d) =>
          depts[d].map((s) => {
            const count = items.filter((i) => i.subjectCode === s.code).length;
            return (
              <Link
                key={s.code}
                href={`/materias/${s.code}`}
                onClick={closeMenu}
                className="flex flex-col gap-[3px] rounded-xl border border-rule bg-surface p-3.5 text-left hover:shadow-card"
              >
                <span className="eyebrow">{d}</span>
                <span className="mt-0.5 font-mono text-[1.05rem] font-semibold text-blue-deep">{s.code}</span>
                <span className="text-[.86rem]">{s.name}</span>
                <span className="mt-1 text-[.76rem] text-stone-light">
                  {count} {count === 1 ? "publicação" : "publicações"}
                </span>
              </Link>
            );
          })
        )}
      </div>
    </>
  );
}

/** Põe ou tira a matéria de "Minhas disciplinas". */
function MySubjectButton({ code }: { code: string }) {
  const mine = useStore((s) => s.mySubjects.includes(code));
  const toggleMySubject = useStore((s) => s.toggleMySubject);
  const showToast = useUI((s) => s.showToast);

  async function toggle() {
    const res = await toggleMySubject(code);
    showToast(res.ok ? (mine ? "Removida das suas disciplinas." : "Adicionada às suas disciplinas.") : res.error);
  }

  return (
    <button type="button" onClick={toggle} aria-pressed={mine} className={`btn shrink-0 ${mine ? "btn-ghost text-blue-deep" : "btn-secondary"}`}>
      {mine ? <Check size={15} /> : <Plus size={15} />}
      {mine ? "Nas minhas disciplinas" : "Adicionar às minhas"}
    </button>
  );
}

export function SubjectView({ code }: { code: string }) {
  const items = useStore((s) => s.items);
  const subjects = useAllSubjects();
  const subject = subjects.find((s) => s.code === code);
  if (!subject) return <EmptyState title="Matéria não encontrada." />;

  const list = items.filter((i) => i.subjectCode === code);
  return (
    <>
      <div className="mb-1.5 rounded-xl border border-rule bg-surface px-[22px] py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">
              {subject.dept} · <span className="font-mono">{subject.code}</span>
            </span>
            {/* o nome é o destaque; o código vai na linha de cima, pequeno */}
            <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-.01em]">{subject.name}</h1>
          </div>
          <MySubjectButton code={subject.code} />
        </div>
        <p className="mt-2 text-[.82rem] text-stone">
          {list.filter((i) => i.kind === "material").length} materiais · {list.filter((i) => i.kind === "post").length} fóruns
        </p>
      </div>
      <ItemsView items={list} />
    </>
  );
}
