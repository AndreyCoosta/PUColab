"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useAllSubjects } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { exactSubject, matchSubjects } from "@/lib/utils";

/**
 * Busca no estilo do Reddit: enquanto digita, sugere disciplinas (vai direto para a
 * página delas); Enter com o código exato também vai para a disciplina; qualquer outro
 * texto, com Enter, busca nas publicações.
 */
export default function SearchBox() {
  const router = useRouter();
  const subjects = useAllSubjects();
  const { searchText, setSearchText, setSearch, closeMenu } = useUI();
  const [open, setOpen] = useState(false);
  // active: opção marcada pelas setas (é a que o Enter escolhe). hover: só destaque do mouse,
  // para um ponteiro parado sobre a lista não sequestrar o Enter quando ela reaparece.
  const [active, setActive] = useState(-1);
  const [hover, setHover] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const text = searchText.trim();
  const matches = matchSubjects(subjects, text);
  // Opções: as disciplinas e, por último, "buscar nas publicações".
  const count = text ? matches.length + 1 : 0;
  const showList = open && count > 0;

  // Fecha ao tocar fora da caixa.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function goToSubject(code: string) {
    closeMenu();
    setOpen(false);
    inputRef.current?.blur();
    router.push(`/materias/${code}`);
  }

  function searchPosts() {
    setSearch(text);
    setOpen(false);
    inputRef.current?.blur();
  }

  function choose(index: number) {
    if (index < matches.length) goToSubject(matches[index].code);
    else searchPosts();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!count) return;
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + count) % count);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showList && active >= 0) return choose(active);
      const exact = exactSubject(subjects, text);
      if (exact) return goToSubject(exact.code);
      searchPosts();
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const option = (i: number) =>
    `flex w-full items-baseline gap-2.5 rounded-md px-3 py-2 text-left text-[.9rem] ${i === active || i === hover ? "bg-paper" : ""}`;

  return (
    <div ref={boxRef} className="relative order-5 min-w-40 flex-[1_1_100%] sm:order-2 sm:max-w-[640px] sm:flex-[1_1_260px]">
      <div className="flex items-center gap-2 rounded-xl border border-transparent px-3 py-2 hover:bg-chip focus-within:border-blue focus-within:bg-chip focus-within:ring-1 focus-within:ring-blue">
        <Search size={16} className="shrink-0 text-stone-light" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label="Buscar matérias e publicações"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          value={searchText}
          onChange={(e) => {
            setSearchText(e.target.value);
            setOpen(true);
            setActive(-1);
            setHover(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Buscar por matéria, código ou título..."
          // o contorno de foco fica na caixa inteira (focus-within acima), não só no campo
          style={{ outline: "none" }}
          className="w-full bg-transparent text-[.92rem] outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </div>

      {showList && (
        <div
          id={listId}
          role="listbox"
          aria-label="Sugestões"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-90 rounded-xl border border-rule bg-surface p-1 shadow-card"
        >
          {matches.length > 0 && <div className="px-3 pb-1 pt-1.5 text-[.78rem] font-medium text-stone">Matérias</div>}
          {matches.map((s, i) => (
            <button
              key={s.code}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              // mousedown, não click: o clique tiraria o foco da caixa antes de escolher
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(-1)}
              className={option(i)}
            >
              <span className="shrink-0 font-mono text-[.8rem] text-blue-deep">{s.code}</span>
              <span className="min-w-0 truncate">{s.name}</span>
            </button>
          ))}
          <button
            id={`${listId}-${matches.length}`}
            type="button"
            role="option"
            aria-selected={active === matches.length}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(matches.length)}
            onMouseEnter={() => setHover(matches.length)}
            onMouseLeave={() => setHover(-1)}
            className={`${option(matches.length)} ${matches.length ? "mt-1 border-t border-rule pt-2.5" : ""}`}
          >
            <Search size={14} className="shrink-0 self-center text-stone" />
            <span className="min-w-0 truncate">
              Buscar “{text}” nas publicações
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
