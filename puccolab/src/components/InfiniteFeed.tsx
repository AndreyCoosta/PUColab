"use client";

import { useCallback } from "react";
import { useStore, FEED_PAGE, type FeedParams } from "@/store/useStore";
import ItemCard from "@/components/ItemCard";
import WindowedList, { type PageResult } from "@/components/WindowedList";

/**
 * Lista do feed carregada por partes: busca no banco só as páginas perto da tela (public.feed_page,
 * 0024) e descarrega as que ficam longe (WindowedList). Os filtros vêm em `params`; quem usa troca a
 * `key` quando eles mudam, e a lista recomeça do topo.
 */
export default function InfiniteFeed({ params, empty }: { params: FeedParams; empty: React.ReactNode }) {
  const fetchPage = useStore((s) => s.fetchPage);
  const forgetItems = useStore((s) => s.forgetItems);
  const items = useStore((s) => s.items);

  const loadPage = useCallback(
    async (i: number): Promise<PageResult> => {
      const res = await fetchPage(params, i * FEED_PAGE);
      return res.ok ? { ok: true, keys: res.ids, done: res.done } : { ok: false };
    },
    [fetchPage, params],
  );

  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <WindowedList
      loadPage={loadPage}
      onUnload={forgetItems}
      pageClassName="flex flex-col gap-3"
      placeholder={<Skeletons />}
      empty={empty}
      endText="Você chegou ao fim."
      renderPage={(ids) =>
        ids.map((id) => {
          const item = byId.get(id); // apagado depois de carregado: some da lista
          return item ? <ItemCard key={id} item={item} /> : null;
        })
      }
    />
  );
}

function Skeletons() {
  return (
    <div className="flex flex-col gap-3" aria-label="Carregando publicações" role="status">
      {[0, 1, 2].map((k) => (
        <div key={k} className="h-[150px] animate-pulse rounded-2xl border border-rule bg-surface" />
      ))}
    </div>
  );
}
