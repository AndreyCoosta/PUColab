"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import LabelInput from "@/components/LabelInput";
import { parseLocal, toDateInput } from "@/lib/calendar";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

type Props = {
  label: string;
  /** "aaaa-mm-dd" ou "" (vazio). */
  value: string;
  onChange: (value: string) => void;
  /** Dia mínimo "aaaa-mm-dd": os anteriores ficam desativados. */
  min?: string;
  /** Mostra "Limpar" (campo opcional). */
  clearable?: boolean;
  className?: string;
};

/**
 * Campo de data com calendário próprio no visual do site (no lugar do seletor do navegador).
 * Mostra "dd/mm/aaaa"; clicar abre o mês, com setas para trocar e "Hoje".
 */
export default function DateField({ label, value, onChange, min, clearable = false, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const current = parseLocal(value);
  const [view, setView] = useState(() => {
    const d = current ?? new Date();
    return d.getFullYear() * 12 + d.getMonth();
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  function toggle() {
    if (!open && current) setView(current.getFullYear() * 12 + current.getMonth());
    setOpen(!open);
  }
  function pick(d: Date) {
    onChange(toDateInput(d));
    setOpen(false);
  }

  const year = Math.floor(view / 12);
  const month = view % 12;
  const first = new Date(year, month, 1).getDay();
  const total = new Date(year, month + 1, 0).getDate();
  const cells = [...Array<null>(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const today = toDateInput(new Date());
  const arrow = "flex size-8 items-center justify-center rounded-[10px] border border-rule text-stone hover:bg-paper hover:text-ink";

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <LabelInput
        label={label}
        type="text"
        readOnly
        value={current ? current.toLocaleDateString("pt-BR") : ""}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
            e.preventDefault();
            toggle();
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="[&_input]:cursor-pointer [&_input]:pr-10"
      />
      <CalendarDays size={17} aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone" />

      {open && (
        <div
          role="dialog"
          aria-label={`Escolher ${label.toLowerCase()}`}
          className="absolute left-0 top-[calc(100%+6px)] z-50 w-[288px] rounded-xl border border-rule bg-surface p-3 shadow-card"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => setView(view - 1)} aria-label="Mês anterior" className={arrow}>
              <ChevronLeft size={16} />
            </button>
            <span className="font-display text-[.98rem] font-semibold text-blue-deep">
              {MONTHS[month]} <span className="font-normal text-stone">{year}</span>
            </span>
            <button type="button" onClick={() => setView(view + 1)} aria-label="Próximo mês" className={arrow}>
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="mb-1 grid grid-cols-7 text-center text-[.72rem] font-medium text-stone-light">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (!d) return <span key={`v${i}`} />;
              const date = new Date(year, month, d);
              const key = toDateInput(date);
              const sel = key === value;
              const isToday = key === today;
              const disabled = !!min && key < min;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(date)}
                  aria-pressed={sel}
                  aria-label={date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
                  className={`flex aspect-square items-center justify-center rounded-[10px] text-[.84rem] tabular-nums transition-colors disabled:cursor-default disabled:opacity-30 ${
                    sel ? "bg-blue font-semibold text-white" : isToday ? "font-semibold text-blue-deep ring-1 ring-inset ring-blue hover:bg-paper" : "hover:bg-paper"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-rule pt-2 text-[.8rem]">
            {clearable ? (
              <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="rounded-md px-1.5 py-0.5 font-medium text-stone hover:bg-paper hover:text-ink">
                Limpar
              </button>
            ) : (
              <span />
            )}
            <button type="button" onClick={() => pick(new Date())} className="rounded-md px-1.5 py-0.5 font-medium text-blue-deep hover:bg-blue-mist">
              Hoje
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
