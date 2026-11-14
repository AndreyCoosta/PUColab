"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { fold, groupByDept } from "@/lib/utils";
import ItemsView from "@/components/ItemsView";
import WindowedList from "@/components/WindowedList";
import SubscribeButton from "@/components/SubscribeButton";
import type { Subject } from "@/lib/types";
import { EmptyState } from "@/components/ItemParts";

export function FeedView() {
  const searchQuery = useUI((s) => s.searchQuery);
  const searching = searchQuery.trim() !== "";

  return (
    <ItemsView
      title={searching ? `Resultados para "${searchQuery}"` : "O que a turma compartilhou"}
    />
  );
}

/**
 * Cartões por página em "Todas as matérias": o catálogo da PUC tem milhares. Só as páginas perto da
 * tela ficam desenhadas (WindowedList); as outras viram espaço da mesma altura.
 */
const DIRECTORY_PAGE = 48;

export function SubjectsDirectory() {
  const counts = useStore((s) => s.counts);
  const subjects = useAllSubjects();
  const closeMenu = useUI((s) => s.closeMenu);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");

  const total = (code: string) => (counts[code] ? counts[code].materials + counts[code].posts : 0);
  const { order } = useMemo(() => groupByDept(subjects), [subjects]);

  const q = fold(query.trim());
  const qCode = q.replace(/\s+/g, "");
  // Sem busca: as com mais publicações primeiro (no empate, por código), para o vazio não esconder o resto.
  const list = useMemo(
    () =>
      subjects
        .filter((s) => (!dept || s.dept === dept) && (!q || s.code.toLowerCase().includes(qCode) || fold(s.name).includes(q)))
        .sort((a, b) => total(b.code) - total(a.code) || a.code.localeCompare(b.code)),
    // total só lê counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subjects, dept, q, qCode, counts],
  );
  const byCode = useMemo(() => new Map(list.map((x) => [x.code, x])), [list]);
  // As disciplinas já estão na memória: cada "página" é um pedaço da lista filtrada.
  const loadPage = useCallback(
    async (i: number) => ({
      ok: true as const,
      keys: list.slice(i * DIRECTORY_PAGE, (i + 1) * DIRECTORY_PAGE).map((x) => x.code),
      done: (i + 1) * DIRECTORY_PAGE >= list.length,
    }),
    [list],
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
          }}
          placeholder="Filtrar por código ou nome"
          aria-label="Filtrar matérias"
          className="field min-w-0 flex-[1_1_220px]"
        />
        <select
          value={dept}
          onChange={(e) => {
            setDept(e.target.value);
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
      <div className="mt-4">
        {/* key: filtro novo, lista nova (recomeça do topo) */}
        <WindowedList
          key={`${q}|${dept}|${list.length}`}
          loadPage={loadPage}
          pageClassName="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3"
          placeholder={null}
          empty={<EmptyState title="Nenhuma matéria encontrada." />}
          renderPage={(codes) => codes.map((code) => <SubjectCard key={code} s={byCode.get(code)!} count={total(code)} onClick={closeMenu} />)}
        />
      </div>
    </>
  );
}

function SubjectCard({ s, count, onClick }: { s: Subject; count: number; onClick: () => void }) {
  return (
    <Link
      href={`/materias/${s.code}`}
      onClick={onClick}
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
}

export function SubjectView({ code }: { code: string }) {
  const count = useStore((s) => s.counts[code]);
  const subjects = useAllSubjects();
  const subject = subjects.find((s) => s.code === code);
  if (!subject) return <EmptyState title="Matéria não encontrada." />;

  return (
    <>
      <div className="mb-1.5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rule bg-surface px-[22px] py-5">
        <div className="min-w-0">
          <span className="eyebrow">
            {subject.dept} · <span className="font-mono">{subject.code}</span>
          </span>
          {/* o nome é o destaque; o código vai na linha de cima, pequeno */}
          <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-.01em]">{subject.name}</h1>
          <p className="mt-2 text-[.82rem] text-stone">
            {count?.materials ?? 0} materiais · {count?.posts ?? 0} fóruns
          </p>
        </div>
        <SubscribeButton code={subject.code} />
      </div>
      <ItemsView subject={code} />
    </>
  );
}
