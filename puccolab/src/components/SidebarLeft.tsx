"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, BookOpen, ChevronDown, Home } from "lucide-react";
import { useAllSubjects } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { groupByDept } from "@/lib/utils";

const sideLink =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[9px] text-left text-[.9rem] font-medium hover:bg-surface [&_svg]:shrink-0";
const sideActive =
  "bg-blue-mist text-blue-deep hover:bg-blue-mist [&_svg]:text-blue-deep";

const COLLAPSED_KEY = "puccolab-depts-fechados";

/** Departamentos que a pessoa encolheu, lembrados neste navegador. */
function useCollapsedDepts() {
  const [collapsed, setCollapsed] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  function toggle(dept: string) {
    const next = collapsed.includes(dept)
      ? collapsed.filter((d) => d !== dept)
      : [...collapsed, dept];
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
    } catch {
      // armazenamento bloqueado: vale só para esta visita
    }
  }
  return { collapsed, toggle };
}

export default function SidebarLeft() {
  const pathname = usePathname();
  const router = useRouter();
  const subjects = useAllSubjects();
  const { feedFilter, setFilter, menuOpen, setMenuOpen, resetNav } = useUI();
  // TODO: mostrar só as disciplinas do curso do usuário quando o perfil tiver o curso.
  const { depts, order } = groupByDept(subjects);
  const { collapsed, toggle } = useCollapsedDepts();

  const activeCode = pathname.startsWith("/materias/")
    ? decodeURIComponent(pathname.split("/")[2] ?? "")
    : null;

  function showSaved() {
    setFilter("saved");
    setMenuOpen(false);
    router.push("/");
  }

  return (
    <>
      <aside
        className={`flex flex-col gap-[18px] max-[760px]:fixed max-[760px]:top-0 max-[760px]:z-210 max-[760px]:h-screen max-[760px]:w-[270px] max-[760px]:overflow-y-auto max-[760px]:border-r max-[760px]:border-rule max-[760px]:bg-surface max-[760px]:p-[18px] max-[760px]:transition-[left] max-[760px]:duration-200 min-[761px]:sticky min-[761px]:top-20 ${
          menuOpen
            ? "max-[760px]:left-0 max-[760px]:shadow-[2px_0_24px_rgba(0,0,0,.18)]"
            : "max-[760px]:-left-[300px]"
        }`}
      >
        <nav className="flex flex-col gap-0.5">
          <Link
            href="/"
            onClick={resetNav}
            className={`${sideLink} ${pathname === "/" && feedFilter !== "saved" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <Home size={15} /> Início
          </Link>
          <Link
            href="/materias"
            onClick={resetNav}
            className={`${sideLink} ${pathname === "/materias" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <BookOpen size={15} /> Todas as matérias
          </Link>
          <button
            type="button"
            onClick={showSaved}
            className={`${sideLink} ${feedFilter === "saved" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <Bookmark size={15} /> Salvos
          </button>
        </nav>

        <div>
          {order.map((d) => {
            const isOpen = !collapsed.includes(d);
            const listId = `depto-${d.replace(/\W+/g, "-")}`;
            return (
              <div key={d} className="mb-1.5">
                <button
                  type="button"
                  onClick={() => toggle(d)}
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 pb-1 pt-3 text-left text-[.8rem] font-semibold text-stone hover:text-ink"
                >
                  <span>
                    {d}
                    {!isOpen}
                  </span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform ${isOpen ? "" : "-rotate-90"}`}
                  />
                </button>
                <div id={listId} hidden={!isOpen}>
                  {depts[d].map((s) => {
                    const active = activeCode === s.code;
                    return (
                      <Link
                        key={s.code}
                        href={`/materias/${s.code}`}
                        onClick={resetNav}
                        title={s.name}
                        className={`flex w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left ${active ? "bg-blue-mist" : "hover:bg-surface"}`}
                      >
                        <span
                          className={`shrink-0 font-mono text-[.76rem] ${active ? "font-semibold text-blue-deep" : "text-stone"}`}
                        >
                          {s.code}
                        </span>
                        <span
                          className={`text-[.85rem] leading-snug ${active ? "text-blue-deep" : "text-ink"}`}
                        >
                          {s.name}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-[10px] border border-rule bg-surface px-3.5 py-3 text-[.78rem] text-stone">
          <strong className="text-ink">PUColab</strong> é um mural de materiais
          e fóruns entre estudantes. Entre com sua conta para publicar, votar e
          comentar.
        </div>
      </aside>

      {menuOpen && (
        <div
          className="fixed inset-0 z-190 bg-[rgba(20,23,28,.4)] min-[761px]:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden
        />
      )}
    </>
  );
}
