"use client";

import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { filterAndSort, type FeedFilter, type FeedSort } from "@/lib/utils";
import type { Item } from "@/lib/types";
import ChoiceMenu from "@/components/ChoiceMenu";
import ItemCard from "@/components/ItemCard";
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

/** Lista com abas (Tudo/Materiais/Fóruns) e menu de ordenação — o renderItemsView do protótipo. */
export default function ItemsView({ title, subtitle, items }: { title?: string; subtitle?: string; items: Item[] }) {
  const savedIds = useStore((s) => s.savedIds);
  const user = useStore((s) => s.user);
  const { searchQuery, feedFilter, feedSort, setFilter, setSort } = useUI();
  const list = filterAndSort(items, { query: searchQuery, filter: feedFilter, sort: feedSort, savedIds });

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

      {list.length ? (
        <div className="flex flex-col gap-3">
          {list.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <EmptyState {...empty} />
      )}
    </>
  );
}
