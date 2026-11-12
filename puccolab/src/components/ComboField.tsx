"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import LabelInput from "@/components/LabelInput";

export type ComboOption = { value: string; label: string };

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboOption[];
  /** Aceita texto livre além das opções (ex.: curso). Sem isso, funciona como um select. */
  allowCustom?: boolean;
  maxLength?: number;
  className?: string;
  /** Com allowCustom: false mostra sempre a lista inteira (ex.: horários), sem filtrar pelo texto. */
  filter?: boolean;
};

/**
 * Campo com lista de opções no visual do site (no lugar do <datalist>/<select> do navegador).
 * Com `allowCustom`, digitar filtra a lista e o texto digitado vale como valor; sem ele, só dá
 * para escolher uma opção. Teclado: setas, Enter, Esc.
 */
export default function ComboField({ label, value, onChange, options, allowCustom = false, maxLength, className = "", filter = true }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);
  const shown = allowCustom ? value : (selected?.label ?? "");
  const q = allowCustom && filter ? value.trim().toLowerCase() : "";
  const filtered = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

  // Fecha ao tocar fora.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // Mantém a opção marcada pelo teclado visível na lista; ao abrir, mostra a escolhida.
  useEffect(() => {
    if (!open) return;
    const i = active >= 0 ? active : filtered.findIndex((o) => o.value === value);
    if (i >= 0) document.getElementById(`${listId}-${i}`)?.scrollIntoView({ block: active >= 0 ? "nearest" : "center" });
    // só ao abrir e ao mover pelo teclado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active, listId]);

  function choose(o: ComboOption) {
    onChange(o.value);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!filtered.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + filtered.length) % filtered.length);
    } else if (e.key === "Enter" && open && active >= 0 && filtered[active]) {
      e.preventDefault(); // escolhe a opção em vez de enviar o formulário
      choose(filtered[active]);
    } else if (e.key === "Escape" && open) {
      // Esc fecha só a lista: preventDefault avisa quem ouve no document (ex.: o painel de
      // evento), já que no Next o React também ouve no document e stopPropagation não basta.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (!allowCustom && (e.key === " " || e.key === "Enter") && !open) {
      e.preventDefault();
      setOpen(true);
    }
  }

  return (
    <div
      ref={boxRef}
      className={`relative ${className}`}
      // Sair do campo pelo teclado (Tab) também fecha a lista.
      onBlur={(e) => !boxRef.current?.contains(e.relatedTarget as Node | null) && setOpen(false)}
    >
      <LabelInput
        label={label}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete={allowCustom ? "list" : "none"}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        readOnly={!allowCustom}
        value={shown}
        maxLength={maxLength}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onClick={() => setOpen(allowCustom ? true : !open)}
        onKeyDown={onKeyDown}
        className={`[&_input]:pr-10 [&_input]:text-ellipsis ${allowCustom ? "" : "[&_input]:cursor-pointer"}`}
      />
      <ChevronDown
        size={18}
        aria-hidden
        className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone transition-transform ${open ? "rotate-180" : ""}`}
      />

      {open && filtered.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          // a lista rola, e o Chrome daria foco a ela no Tab: o Tab deve ir para o próximo campo
          tabIndex={-1}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-xl border border-rule bg-surface p-1 shadow-card"
        >
          {filtered.map((o, i) => {
            const isSelected = o.value === value;
            return (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={isSelected}
                // mousedown, não click: o clique tiraria o foco do campo antes de escolher
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-[.92rem] ${
                  i === active ? "bg-chip" : ""
                } ${isSelected ? "font-semibold text-blue-deep" : ""}`}
              >
                {o.label}
                {isSelected && <Check size={16} className="shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
