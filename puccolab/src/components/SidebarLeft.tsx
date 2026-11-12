"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, BookOpen, ChevronDown, Home, LayoutDashboard, Wrench } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import type { Subject } from "@/lib/types";
import { useUI } from "@/store/useUI";
import { groupByDept } from "@/lib/utils";

const sideLink =
  "relative flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-[9px] text-left text-[.9rem] font-medium hover:bg-sidebar-hover [&_svg]:shrink-0 focus-visible:bg-chip focus-visible:outline-none";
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

/** Chave da seção "Minhas disciplinas" na lista de seções encolhidas. */
const MINE = "__minhas__";

function SubjectLink({ s, active, onClick }: { s: Subject; active: boolean; onClick: () => void }) {
  return (
    <Link
      href={`/materias/${s.code}`}
      onClick={onClick}
      title={s.name}
      className={`flex w-full items-baseline gap-2 rounded-[10px] px-2.5 py-1.5 text-left ${active ? "bg-blue-mist" : "hover:bg-sidebar-hover"}`}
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
}

export default function SidebarLeft() {
  const pathname = usePathname();
  const router = useRouter();
  const subjects = useAllSubjects();
  const { feedFilter, setFilter, menuOpen, setMenuOpen, resetNav, closeMenu } = useUI();
  const mySubjects = useStore((s) => s.mySubjects);
  const isAdmin = useStore((s) => s.user?.isAdmin ?? false);
  // "Minhas disciplinas" (do cadastro ou da página da matéria) vêm primeiro; todas, por departamento, depois.
  const mine = mySubjects.map((c) => subjects.find((s) => s.code === c)).filter((s): s is Subject => !!s);
  const { depts, order } = groupByDept(subjects);
  const { collapsed, toggle } = useCollapsedDepts();

  // Minimizado = só ícones, e só no desktop; no celular o menu é sempre a gaveta completa.
  // Quem esconde e centraliza é o CSS (globals.css, html[data-sidebar="collapsed"]), para
  // valer desde a primeira pintura, antes de o React carregar o estado salvo.
  const hideRail = "rail-hide";
  const railLink = "rail-link";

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
        className={`flex flex-col gap-3 max-[760px]:fixed max-[760px]:top-[var(--header-h,0px)] max-[760px]:z-210 max-[760px]:h-[calc(100dvh-var(--header-h,0px))] max-[760px]:w-[270px] max-[760px]:overflow-y-auto max-[760px]:border-r max-[760px]:border-rule max-[760px]:bg-sidebar max-[760px]:p-[18px] max-[760px]:transition-[left] max-[760px]:duration-200 min-[761px]:sticky min-[761px]:top-16 min-[761px]:h-[calc(100vh-4rem)] min-[761px]:overflow-y-auto min-[761px]:overflow-x-hidden min-[761px]:border-r min-[761px]:border-rule min-[761px]:bg-sidebar ${
"rail-aside min-[761px]:p-3"
        } ${
          menuOpen
            ? "max-[760px]:left-0 max-[760px]:shadow-[2px_0_24px_rgba(0,0,0,.18)]"
            : "max-[760px]:-left-[300px]"
        }`}
      >
        <nav className="flex flex-col gap-0.5">
          <Link
            href="/"
            onClick={resetNav}
            aria-label="Início"
            className={`${sideLink} ${railLink} ${pathname === "/" && feedFilter !== "saved" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <Home size={15} /> <span className={hideRail}>Início</span>
            <span className="rail-tip" aria-hidden>Início</span>
          </Link>
          <Link
            href="/materias"
            onClick={closeMenu}
            aria-label="Todas as matérias"
            className={`${sideLink} ${railLink} ${pathname === "/materias" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <BookOpen size={15} /> <span className={hideRail}>Todas as matérias</span>
            <span className="rail-tip" aria-hidden>Todas as matérias</span>
          </Link>
          <button
            type="button"
            onClick={showSaved}
            aria-label="Salvos"
            className={`${sideLink} ${railLink} ${feedFilter === "saved" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <Bookmark size={15} /> <span className={hideRail}>Salvos</span>
            <span className="rail-tip" aria-hidden>Salvos</span>
          </button>
        </nav>

        {isAdmin && (
          <nav aria-label="Administração" className="flex flex-col gap-0.5 border-t border-rule pt-3">
            <span className={`px-2.5 pb-1 text-[.72rem] font-semibold uppercase tracking-wide text-red-deep ${hideRail}`}>Admin</span>
            <Link
              href="/admin"
              onClick={closeMenu}
              aria-label="Painel de controle"
              className={`${sideLink} ${railLink} ${pathname === "/admin" ? sideActive : "[&_svg]:text-stone"}`}
            >
              <LayoutDashboard size={15} /> <span className={hideRail}>Painel de controle</span>
              <span className="rail-tip" aria-hidden>Painel de controle</span>
            </Link>
            <Link
              href="/admin/testes"
              onClick={closeMenu}
              aria-label="Área de testes"
              className={`${sideLink} ${railLink} ${pathname === "/admin/testes" ? sideActive : "[&_svg]:text-stone"}`}
            >
              <Wrench size={15} /> <span className={hideRail}>Área de testes</span>
              <span className="rail-tip" aria-hidden>Área de testes</span>
            </Link>
          </nav>
        )}

        <div className={`divide-y divide-rule border-t border-rule ${hideRail}`}>
          {mine.length > 0 && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => toggle(MINE)}
                aria-expanded={!collapsed.includes(MINE)}
                aria-controls="depto-minhas"
                className="flex w-full items-center justify-between rounded-[10px] px-2.5 pb-1 pt-2 text-left text-[.8rem] font-semibold text-blue-deep"
              >
                <span>Minhas disciplinas</span>
                <ChevronDown size={15} className={`transition-transform ${collapsed.includes(MINE) ? "-rotate-90" : ""}`} />
              </button>
              <div id="depto-minhas" hidden={collapsed.includes(MINE)}>
                {mine.map((s) => (
                  <SubjectLink key={s.code} s={s} active={activeCode === s.code} onClick={closeMenu} />
                ))}
              </div>
            </div>
          )}
          {order.map((d) => {
            const isOpen = !collapsed.includes(d);
            const listId = `depto-${d.replace(/\W+/g, "-")}`;
            return (
              <div key={d} className="py-1.5">
                <button
                  type="button"
                  onClick={() => toggle(d)}
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  className="flex w-full items-center justify-between rounded-[10px] px-2.5 pb-1 pt-2 text-left text-[.8rem] font-semibold text-stone hover:text-ink"
                >
                  <span>{d}</span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform ${isOpen ? "" : "-rotate-90"}`}
                  />
                </button>
                <div id={listId} hidden={!isOpen}>
                  {depts[d].map((s) => (
                    <SubjectLink key={s.code} s={s} active={activeCode === s.code} onClick={closeMenu} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className={`mt-auto border-t border-rule px-2.5 pt-3 text-[.78rem] text-stone ${hideRail}`}>
          <strong className="text-ink">PUColab</strong> é um mural de materiais
          e fóruns entre estudantes. Entre com sua conta para publicar, votar e
          comentar.
        </div>
      </aside>

      {menuOpen && (
        <div
          className="fixed inset-x-0 bottom-0 top-[var(--header-h,0px)] z-190 bg-[rgba(20,23,28,.4)] min-[761px]:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden
        />
      )}
    </>
  );
}
