"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { fold, groupByDept } from "@/lib/utils";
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

/** Cartões por vez em "Todas as matérias": o catálogo da PUC tem milhares. */
const DIRECTORY_PAGE = 60;

export function SubjectsDirectory() {
  const items = useStore((s) => s.items);
  const subjects = useAllSubjects();
  const closeMenu = useUI((s) => s.closeMenu);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");
  const [limit, setLimit] = useState(DIRECTORY_PAGE);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((i) => m.set(i.subjectCode, (m.get(i.subjectCode) ?? 0) + 1));
    return m;
  }, [items]);
  const { order } = useMemo(() => groupByDept(subjects), [subjects]);

  const q = fold(query.trim());
  const qCode = q.replace(/\s+/g, "");
  // Sem busca: as com mais publicações primeiro (no empate, por código), para o vazio não esconder o resto.
  const list = useMemo(
    () =>
      subjects
        .filter((s) => (!dept || s.dept === dept) && (!q || s.code.toLowerCase().includes(qCode) || fold(s.name).includes(q)))
        .sort((a, b) => (counts.get(b.code) ?? 0) - (counts.get(a.code) ?? 0) || a.code.localeCompare(b.code)),
    [subjects, dept, q, qCode, counts],
  );

  return (
    <>
      <div className="mb-1.5">
        <h1 className="text-[1.75rem] font-normal tracking-[-.01em]">Matérias</h1>
        <p className="mt-1 text-[.9rem] text-stone">
          {subjects.length} disciplinas da PUC. As com mais materiais e fóruns aparecem primeiro.
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(DIRECTORY_PAGE);
          }}
          placeholder="Filtrar por código ou nome"
          aria-label="Filtrar matérias"
          className="field min-w-0 flex-[1_1_220px]"
        />
        <select
          value={dept}
          onChange={(e) => {
            setDept(e.target.value);
            setLimit(DIRECTORY_PAGE);
          }}
          aria-label="Departamento"
          className="field flex-[0_1_auto]"
        >
          <option value="">Todos os departamentos</option>
          {order.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="Nenhuma matéria encontrada." />
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
          {list.slice(0, limit).map((s) => {
            const count = counts.get(s.code) ?? 0;
            return (
              <Link
                key={s.code}
                href={`/materias/${s.code}`}
                onClick={closeMenu}
                className="flex flex-col gap-[3px] rounded-xl border border-rule bg-surface p-3.5 text-left hover:shadow-card"
              >
                <span className="eyebrow">{s.dept}</span>
                <span className="mt-0.5 font-mono text-[1.05rem] font-semibold text-blue-deep">{s.code}</span>
                <span className="text-[.86rem]">{s.name}</span>
                <span className="mt-1 text-[.76rem] text-stone-light">
                  {count} {count === 1 ? "publicação" : "publicações"}
                </span>
              </Link>
            );
          })}
        </div>
      )}
      {list.length > limit && (
        <button type="button" onClick={() => setLimit(limit + DIRECTORY_PAGE)} className="btn btn-secondary mx-auto mt-4 flex">
          Mostrar mais ({list.length - limit} restantes)
        </button>
      )}
    </>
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
        <span className="eyebrow">
          {subject.dept} · <span className="font-mono">{subject.code}</span>
        </span>
        {/* o nome é o destaque; o código vai na linha de cima, pequeno */}
        <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-.01em]">{subject.name}</h1>
        <p className="mt-2 text-[.82rem] text-stone">
          {list.filter((i) => i.kind === "material").length} materiais · {list.filter((i) => i.kind === "post").length} fóruns
        </p>
      </div>
      <ItemsView items={list} />
    </>
  );
}
