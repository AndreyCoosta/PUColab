"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Link2, MessageSquare } from "lucide-react";
import { useStore } from "@/store/useStore";
import type { Item } from "@/lib/types";

/**
 * "Referenciar publicação": busca posts e materiais (no banco, como o feed) e devolve o escolhido.
 * Abre embaixo do campo de descrição; Esc ou clique fora fecha.
 */
export default function RefPicker({ onPick }: { onPick: (item: Item) => void }) {
  const fetchPage = useStore((s) => s.fetchPage);
  const items = useStore((s) => s.items);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[] | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Busca enquanto digita (com uma pausa curta); vazio mostra as mais recentes.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(async () => {
      const res = await fetchPage({ query, sort: "new" }, 0, 8);
      if (alive) setIds(res.ok ? res.ids : []);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, query, fetchPage]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // fecha só a busca, não o painel de publicar
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const found = (ids ?? []).map((id) => items.find((i) => i.id === id)).filter((i): i is Item => !!i);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-[.8rem] font-medium text-blue-deep hover:underline"
      >
        <Link2 size={14} /> Referenciar publicação
      </button>
      {open && (
        <div role="dialog" aria-label="Referenciar publicação" className="absolute left-0 top-[calc(100%+6px)] z-80 w-[min(420px,85vw)] rounded-xl border border-rule bg-surface p-2 shadow-card">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por título, matéria ou autor"
            aria-label="Buscar publicação"
            className="field w-full"
          />
          <ul className="mt-1.5 max-h-64 overflow-y-auto">
            {ids === null ? (
              <li className="px-2.5 py-2 text-[.82rem] text-stone">Buscando…</li>
            ) : found.length === 0 ? (
              <li className="px-2.5 py-2 text-[.82rem] text-stone">Nenhuma publicação encontrada.</li>
            ) : (
              found.map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(it);
                      setOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-paper"
                  >
                    {it.kind === "material" ? (
                      <FileText size={15} className="mt-[3px] shrink-0 text-stone" />
                    ) : (
                      <MessageSquare size={15} className="mt-[3px] shrink-0 text-stone" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-[.88rem] font-medium text-ink">{it.title}</span>
                      <span className="block truncate text-[.76rem] font-normal text-stone">
                        {it.kind === "material" ? "Material" : "Fórum"} · {it.subjectName} · {it.author}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
