"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Até onde, além da tela, uma página fica carregada (acima e abaixo). Mais perto que isso ela é
 * buscada; mais longe, sai da tela (e da memória) e vira um espaço vazio da mesma altura (a
 * rolagem não pula), que volta a carregar se a pessoa rolar de volta.
 */
const MARGIN = "1500px 0px";

/** Uma página: chaves em ordem (null = ainda não veio ou foi descarregada). */
type Page = { keys: string[] | null; height: number; loading: boolean; error: boolean };
const blank = (): Page => ({ keys: null, height: 0, loading: false, error: false });

export type PageResult = { ok: true; keys: string[]; done: boolean } | { ok: false };

type Props = {
  /** Busca a página i (0, 1, 2...). `done`: não há páginas depois desta. */
  loadPage: (i: number) => Promise<PageResult>;
  /** Desenha os itens de uma página. */
  renderPage: (keys: string[]) => React.ReactNode;
  /** Chamado quando uma página sai da tela (para tirar da memória o que ela usava). */
  onUnload?: (keys: string[]) => void;
  /** Classes de cada página (lista em coluna, grade...). */
  pageClassName: string;
  /** Cartões de espera da primeira vez que uma página carrega. */
  placeholder: React.ReactNode;
  empty: React.ReactNode;
  /** Texto no fim da lista (some se tudo coube numa página). */
  endText?: string;
};

/**
 * Lista carregada por partes: busca só as páginas perto da tela e descarrega as que ficam longe.
 * Usada pelo feed (páginas vêm do banco) e por "Todas as matérias" (páginas da lista local).
 * Quem usa troca a `key` do componente quando os filtros mudam, e a lista recomeça do topo.
 */
export default function WindowedList({ loadPage, renderPage, onUnload, pageClassName, placeholder, empty, endText }: Props) {
  const [pages, setPages] = useState<Page[]>(() => [blank()]);
  const [done, setDone] = useState(false);

  // Cópias para os callbacks dos observers (que não podem ler o estado do render).
  const pagesRef = useRef(pages);
  const doneRef = useRef(done);
  const near = useRef(new Set<number>());
  const heights = useRef(new Map<number, number>());
  const alive = useRef(true);
  // Páginas já pedidas e ainda não respondidas: dois avisos seguidos não pedem a mesma duas vezes.
  const inflight = useRef(new Set<number>());
  useEffect(() => {
    pagesRef.current = pages;
    doneRef.current = done;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    async (i: number) => {
      if (inflight.current.has(i)) return;
      inflight.current.add(i);
      setPages((ps) => ps.map((p, k) => (k === i ? { ...p, loading: true, error: false } : p)));
      const res = await loadPage(i);
      inflight.current.delete(i);
      if (!alive.current) return;
      if (!res.ok) {
        setPages((ps) => ps.map((p, k) => (k === i ? { ...p, loading: false, error: true } : p)));
        return;
      }
      if (res.done) setDone(true);
      setPages((ps) => ps.map((p, k) => (k === i ? { ...p, keys: res.keys, loading: false } : p)));
    },
    [loadPage],
  );

  /** Confere o que está perto da tela: busca o que falta, descarrega o que ficou longe. */
  const sync = useCallback(() => {
    const ps = pagesRef.current;
    ps.forEach((p, i) => {
      const isNear = near.current.has(i);
      if (isNear && p.keys === null && !p.loading && !p.error) void load(i);
      if (!isNear && p.keys !== null) {
        const keys = p.keys;
        const height = heights.current.get(i) ?? p.height;
        setPages((cur) => cur.map((x, k) => (k === i ? { ...x, keys: null, height } : x)));
        onUnload?.(keys);
      }
    });
    // Fim da lista perto da tela e a última página já veio: abre a próxima.
    const last = ps[ps.length - 1];
    if (near.current.has(-1) && last.keys !== null && !doneRef.current) setPages((cur) => [...cur, blank()]);
  }, [load, onUnload]);

  // Observers: um avisa quando cada página (ou o fim da lista) chega perto da tela;
  // o outro guarda a altura de cada página, para o espaço vazio que fica no lugar dela.
  const io = useRef<IntersectionObserver | null>(null);
  const ro = useRef<ResizeObserver | null>(null);
  const els = useRef(new Map<number, HTMLElement>());
  useEffect(() => {
    io.current = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number((e.target as HTMLElement).dataset.page);
          if (e.isIntersecting) near.current.add(i);
          else near.current.delete(i);
        }
        sync();
      },
      { rootMargin: MARGIN },
    );
    ro.current = new ResizeObserver((entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (el.dataset.loaded === "1") heights.current.set(Number(el.dataset.page), el.offsetHeight);
      }
    });
    els.current.forEach((el) => {
      io.current?.observe(el);
      ro.current?.observe(el);
    });
    return () => {
      io.current?.disconnect();
      ro.current?.disconnect();
    };
  }, [sync]);

  // Depois de cada página chegar: confere de novo (a próxima pode já estar perto da tela).
  useEffect(() => {
    const t = setTimeout(sync, 0);
    return () => clearTimeout(t);
  }, [pages, done, sync]);

  const register = useCallback((i: number, el: HTMLElement | null) => {
    const old = els.current.get(i);
    if (old && old !== el) {
      io.current?.unobserve(old);
      ro.current?.unobserve(old);
      els.current.delete(i);
    }
    if (el && old !== el) {
      els.current.set(i, el);
      io.current?.observe(el);
      ro.current?.observe(el);
    }
  }, []);

  const first = pages[0];
  if (first.keys !== null && first.keys.length === 0 && done) return <>{empty}</>;

  // Um item que mudou de página entre uma busca e outra (votos) não aparece duas vezes.
  const seen = new Set<string>();
  return (
    <div className="flex flex-col gap-3">
      {pages.map((p, i) => {
        if (p.keys === null) {
          // Ainda não veio ou foi descarregada: espaço da mesma altura (ou cartões de espera).
          return (
            <div key={i} data-page={i} ref={(el) => register(i, el)} style={p.height ? { height: p.height } : undefined}>
              {p.error ? (
                <div className="rounded-xl border border-rule bg-surface p-5 text-center text-[.9rem] text-stone">
                  Não foi possível carregar.{" "}
                  <button type="button" onClick={() => void load(i)} className="font-medium text-blue-deep underline">
                    Tentar de novo
                  </button>
                </div>
              ) : (
                !p.height && placeholder
              )}
            </div>
          );
        }
        const keys = p.keys.filter((k) => !seen.has(k));
        keys.forEach((k) => seen.add(k));
        return (
          <div key={i} data-page={i} data-loaded="1" ref={(el) => register(i, el)} className={pageClassName}>
            {renderPage(keys)}
          </div>
        );
      })}
      {/* Fim da lista: quando chega perto da tela, a próxima página é pedida. */}
      <div data-page={-1} ref={(el) => register(-1, el)} aria-hidden className="h-px" />
      {done && endText && pages.length > 1 && <p className="py-4 text-center text-[.82rem] text-stone-light">{endText}</p>}
    </div>
  );
}
