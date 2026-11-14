"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useAllSubjects } from "@/store/useStore";
import type { Subject } from "@/lib/types";
import { matchSubjects } from "@/lib/utils";

type Props = {
  onPick: (s: Subject) => void;
  /** Códigos que não aparecem nas sugestões (ex.: os já escolhidos). */
  exclude?: string[];
  placeholder?: string;
  "aria-label"?: string;
  autoFocus?: boolean;
};

/**
 * Campo de busca de disciplina: digita código ou nome e escolhe numa lista curta. Serve para o
 * catálogo inteiro da PUC, onde um <select> com milhares de opções não dá para usar.
 * Teclado: setas, Enter, Esc.
 */
export default function SubjectPicker({ onPick, exclude = [], placeholder = "Código ou nome da matéria", autoFocus, ...rest }: Props) {
  const subjects = useAllSubjects();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const matches = matchSubjects(
    exclude.length ? subjects.filter((s) => !exclude.includes(s.code)) : subjects,
    text,
    8,
  );
  const showList = open && matches.length > 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function pick(s: Subject) {
    onPick(s);
    setText("");
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!matches.length) return;
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + matches.length) % matches.length);
    } else if (e.key === "Enter") {
      // Enter nunca envia o formulário em volta: escolhe a sugestão marcada (ou a única).
      e.preventDefault();
      const chosen = active >= 0 ? matches[active] : matches.length === 1 ? matches[0] : null;
      if (chosen) pick(chosen);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <div className="field flex items-center gap-2 focus-within:border-blue">
        <Search size={15} className="shrink-0 text-stone-light" />
        <input
          type="search"
          role="combobox"
          aria-label={rest["aria-label"] ?? "Buscar matéria"}
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          style={{ outline: "none" }}
          className="w-full bg-transparent outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </div>

      {showList && (
        <div
          id={listId}
          role="listbox"
          aria-label="Matérias"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-90 rounded-xl border border-rule bg-surface p-1 shadow-card"
        >
          {matches.map((s, i) => (
            <button
              key={s.code}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              className={`flex w-full items-baseline gap-2.5 rounded-md px-3 py-2 text-left text-[.9rem] hover:bg-paper ${i === active ? "bg-paper" : ""}`}
            >
              <span className="shrink-0 font-mono text-[.8rem] text-blue-deep">{s.code}</span>
              <span className="min-w-0 truncate">{s.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
