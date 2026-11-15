"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
/** Botão com a opção escolhida; ao tocar, mostra as opções (ex.: ordenação do feed). */
export default function ChoiceMenu<T extends string>({
  label,
  options,
  value,
  onChange,
  align = "right",
}: {
  label: string;
  /** [valor, texto na lista, texto curto no botão (opcional, para caber em espaço estreito)] */
  options: [T, string, string?][];
  value: T;
  onChange: (value: T) => void;
  /** Lado do botão em que a lista abre encostada (à esquerda da página, use "left"). */
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.find(([v]) => v === value);
  const current = chosen?.[2] ?? chosen?.[1];

  useEffect(() => {
    if (!open) return;
    // Foco na opção marcada, para usar as setas logo de cara.
    const i = options.findIndex(([v]) => v === value);
    itemsRef.current[i >= 0 ? i : 0]?.focus();
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, options, value]);

  function pick(next: T) {
    onChange(next);
    setOpen(false);
  }

  function onMenuKey(e: React.KeyboardEvent) {
    const i = itemsRef.current.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      itemsRef.current[(i + step + options.length) % options.length]?.focus();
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
        className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-chip px-3.5 py-[7px] text-[.85rem] font-medium hover:brightness-110"
      >
        <span className="text-stone">{label}:</span> {current}
        <ChevronDown size={15} className={`text-stone transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          role="menu"
          onKeyDown={onMenuKey}
          // lista longa (ex.: períodos) rola dentro do menu
          className={`absolute top-[calc(100%+6px)] z-70 max-h-[min(60vh,340px)] min-w-44 overflow-y-auto whitespace-nowrap rounded-lg border border-rule bg-surface p-1 shadow-card ${
            align === "left" ? "left-0" : "right-0"
          }`}
        >
          {options.map(([v, text], i) => (
            <button
              key={v}
              ref={(el) => {
                itemsRef.current[i] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={value === v}
              onClick={() => pick(v)}
              className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[.9rem] hover:bg-paper focus:bg-paper focus:outline-none"
            >
              {text}
              {value === v && <Check size={15} className="text-blue-deep" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
