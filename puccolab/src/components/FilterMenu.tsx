"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useUI } from "@/store/useUI";
import type { FeedFilter } from "@/lib/utils";

const OPTIONS: [FeedFilter, string][] = [
  ["all", "Tudo"],
  ["materials", "Materiais"],
  ["posts", "Fóruns"],
];

/** Botão com o filtro escolhido; ao tocar, mostra as três opções. */
export default function FilterMenu() {
  const { feedFilter, setFilter } = useUI();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);
  // "Salvos" vem do menu lateral; aqui só aparece como nome do filtro atual.
  const label = feedFilter === "saved" ? "Salvos" : OPTIONS.find(([v]) => v === feedFilter)?.[1];

  useEffect(() => {
    if (!open) return;
    // Foco na opção marcada, para usar as setas logo de cara.
    const i = OPTIONS.findIndex(([v]) => v === feedFilter);
    itemsRef.current[i >= 0 ? i : 0]?.focus();
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, feedFilter]);

  function pick(value: FeedFilter) {
    setFilter(value);
    setOpen(false);
  }

  function onMenuKey(e: React.KeyboardEvent) {
    const i = itemsRef.current.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      itemsRef.current[(i + step + OPTIONS.length) % OPTIONS.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
      if (e.key === "Escape") ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-[7px] border border-rule bg-surface px-3 py-[7px] text-[.85rem] font-medium hover:border-stone-light"
      >
        <span className="text-stone">Mostrar:</span> {label}
        <ChevronDown size={15} className={`text-stone transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" onKeyDown={onMenuKey} className="absolute left-0 top-[calc(100%+6px)] z-70 w-44 rounded-lg border border-rule bg-surface p-1 shadow-card">
          {OPTIONS.map(([value, text], i) => (
            <button
              key={value}
              ref={(el) => {
                itemsRef.current[i] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={feedFilter === value}
              onClick={() => pick(value)}
              className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[.9rem] hover:bg-paper focus:bg-paper focus:outline-none"
            >
              {text}
              {feedFilter === value && <Check size={15} className="text-blue-deep" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
