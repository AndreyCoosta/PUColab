"use client";

import { useMemo } from "react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import type { FeedFilter, FeedSort } from "@/lib/utils";
import ChoiceMenu from "@/components/ChoiceMenu";
import InfiniteFeed from "@/components/InfiniteFeed";
import { EmptyState } from "@/components/ItemParts";

// "Salvos" fica no menu lateral, não nas abas.
const TABS: [FeedFilter, string][] = [
  ["all", "Tudo"],
  ["materials", "Materiais"],
  ["posts", "Fóruns"],
];
const SORTS: [FeedSort, string][] = [
  ["hot", "Quentes"],
  ["new", "Recentes"],
  ["top", "Populares"],
];

/**
 * Lista com abas (Tudo/Materiais/Fóruns) e menu de ordenação. As publicações vêm do banco por
 * partes, já filtradas e ordenadas (InfiniteFeed); `subject` restringe a uma disciplina.
 */
export default function ItemsView({ title, subtitle, subject }: { title?: string; subtitle?: string; subject?: string }) {
  const user = useStore((s) => s.user);
  const { searchQuery, feedFilter, feedSort, setFilter, setSort } = useUI();

  // Salvos: os ids de quando a aba foi aberta (tirar um dos salvos não faz a lista recomeçar).
  const params = useMemo(
    () => ({
      kind: feedFilter === "materials" ? ("material" as const) : feedFilter === "posts" ? ("post" as const) : null,
      subject: subject ?? null,
      ids: feedFilter === "saved" ? (user ? useStore.getState().savedIds : []) : null,
      query: searchQuery,
      sort: feedSort,
    }),
    [feedFilter, feedSort, searchQuery, subject, user],
  );

  let empty = { title: "Nada por aqui ainda.", sub: "Seja a primeira pessoa a enviar um material ou abrir um fórum nessa matéria." };
  if (searchQuery.trim()) {
    empty = { title: `Nada encontrado para "${searchQuery}".`, sub: "Tente outro termo ou outro código de matéria — ou seja a primeira pessoa a postar sobre isso." };
  } else if (feedFilter === "saved" && !user) {
    empty = { title: "Entre na sua conta para ver seus salvos.", sub: "Os itens salvos ficam guardados na sua conta, em qualquer aparelho." };
  } else if (feedFilter === "saved") {
    empty = { title: "Você ainda não salvou nada.", sub: "Toque no marcador de um material ou fórum pra guardar aqui." };
  }

  return (
    <>
      <div className="mb-1.5">
        {title && <h1 className="text-[1.75rem] font-normal tracking-[-.01em]">{title}</h1>}
        {subtitle && <p className="mt-1 text-[.9rem] text-stone">{subtitle}</p>}
        <div className="mb-[18px] mt-4 flex flex-wrap items-center justify-between gap-2.5">
          {/* seletor segmentado, como "Banking | Payroll | Books" no Mercury */}
          <div className="flex flex-wrap rounded-[10px] border border-rule p-[2px]" role="tablist">
            {TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={feedFilter === value}
                onClick={() => setFilter(value)}
                className={`rounded-[8px] px-[13px] py-[6px] text-[.85rem] font-medium ${feedFilter === value ? "bg-chip text-ink" : "text-stone hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <ChoiceMenu label="Ordenar" options={SORTS} value={feedSort} onChange={setSort} />
        </div>
      </div>

      {/* key: filtros novos, lista nova (recomeça do topo) */}
      <InfiniteFeed key={JSON.stringify(params)} params={params} empty={<EmptyState {...empty} />} />
    </>
  );
}
