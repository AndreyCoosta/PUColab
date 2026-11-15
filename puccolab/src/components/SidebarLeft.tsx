"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, BookOpen, ChevronDown, GraduationCap, Home, LayoutDashboard, Workflow, Wrench } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import type { Subject } from "@/lib/types";
import { useUI } from "@/store/useUI";
import { groupByDept } from "@/lib/utils";

const sideLink =
  "relative flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-[9px] text-left text-[.9rem] font-medium hover:bg-sidebar-hover [&_svg]:shrink-0 focus-visible:bg-chip focus-visible:outline-none";
const sideActive =
  "bg-blue-mist text-blue-deep hover:bg-blue-mist [&_svg]:text-blue-deep";

const OPEN_KEY = "puccolab-depts-abertos";

/**
 * Seções abertas, lembradas neste navegador. Começa só com "Minhas disciplinas" aberta: com o
 * catálogo inteiro da PUC, abrir todos os departamentos seria uma lista de milhares de matérias.
 */
function useOpenSections() {
  const [opened, setOpened] = useState<string[]>(() => {
    if (typeof window === "undefined") return [MINE];
    try {
      const saved = localStorage.getItem(OPEN_KEY);
      return saved ? JSON.parse(saved) : [MINE];
    } catch {
      return [MINE];
    }
  });
  function toggle(section: string) {
    const next = opened.includes(section) ? opened.filter((d) => d !== section) : [...opened, section];
    setOpened(next);
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify(next));
    } catch {
      // armazenamento bloqueado: vale só para esta visita
    }
  }
  return { isOpen: (section: string) => opened.includes(section), toggle };
}

/** Chave da seção "Minhas disciplinas" na lista de seções abertas. */
const MINE = "__minhas__";

/** Quantos departamentos o menu mostra antes de "Ver todos". */
const FEW_DEPTS = 6;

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
  const user = useStore((s) => s.user);
  // "Minhas disciplinas" (do cadastro ou da página da matéria) vêm primeiro; todas, por departamento, depois.
  const mine = mySubjects.map((c) => subjects.find((s) => s.code === c)).filter((s): s is Subject => !!s);
  const { depts, order } = useMemo(() => groupByDept(subjects), [subjects]);
  const { isOpen, toggle } = useOpenSections();
  const counts = useStore((s) => s.counts);
  const [allDepts, setAllDepts] = useState(false);

  // Minimizado = só ícones, e só no desktop; no celular o menu é sempre a gaveta completa.
  // Quem esconde e centraliza é o CSS (globals.css, html[data-sidebar="collapsed"]), para
  // valer desde a primeira pintura, antes de o React carregar o estado salvo.
  const hideRail = "rail-hide";
  const railLink = "rail-link";

  const activeCode = pathname.startsWith("/materias/")
    ? decodeURIComponent(pathname.split("/")[2] ?? "")
    : null;

  // Só alguns departamentos no menu (a PUC tem dezenas): o da matéria aberta, os das matérias
  // que a pessoa cursa e, para completar, os com mais publicações. O resto, em "Ver todos".
  const shown = useMemo(() => {
    const deptOf = new Map(subjects.map((s) => [s.code, s.dept]));
    const posts = new Map<string, number>();
    for (const [code, c] of Object.entries(counts)) {
      const d = deptOf.get(code);
      if (d) posts.set(d, (posts.get(d) ?? 0) + c.materials + c.posts);
    }
    const picked: string[] = [];
    const add = (d: string | undefined) => d && depts[d] && !picked.includes(d) && picked.push(d);
    add(activeCode ? deptOf.get(activeCode) : undefined);
    mySubjects.forEach((c) => add(deptOf.get(c)));
    [...order].sort((a, b) => (posts.get(b) ?? 0) - (posts.get(a) ?? 0)).forEach((d) => picked.length < FEW_DEPTS && add(d));
    return picked;
  }, [subjects, counts, depts, order, activeCode, mySubjects]);
  // Na ordem alfabética, como antes; com "Ver todos", todos.
  const visible = allDepts ? order : order.filter((d) => shown.includes(d));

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
          <Link
            href="/fluxograma"
            onClick={closeMenu}
            aria-label="Fluxograma"
            className={`${sideLink} ${railLink} ${pathname === "/fluxograma" ? sideActive : "[&_svg]:text-stone"}`}
          >
            <Workflow size={15} /> <span className={hideRail}>Fluxograma</span>
            <span className="rail-tip" aria-hidden>Fluxograma</span>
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
          {user && (
            <Link
              href="/cursadas"
              onClick={closeMenu}
              aria-label="Já cursadas"
              className={`${sideLink} ${railLink} ${pathname === "/cursadas" ? sideActive : "[&_svg]:text-stone"}`}
            >
              <GraduationCap size={15} /> <span className={hideRail}>Já cursadas</span>
              <span className="rail-tip" aria-hidden>Já cursadas</span>
            </Link>
          )}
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
                aria-expanded={isOpen(MINE)}
                aria-controls="depto-minhas"
                className="flex w-full items-center justify-between rounded-[10px] px-2.5 pb-1 pt-2 text-left text-[.8rem] font-semibold text-blue-deep"
              >
                <span>Minhas disciplinas</span>
                <ChevronDown size={15} className={`transition-transform ${isOpen(MINE) ? "" : "-rotate-90"}`} />
              </button>
              <div id="depto-minhas" hidden={!isOpen(MINE)}>
                {isOpen(MINE) &&
                  mine.map((s) => <SubjectLink key={s.code} s={s} active={activeCode === s.code} onClick={closeMenu} />)}
              </div>
            </div>
          )}
          {visible.map((d) => {
            // A matéria aberta agora fica visível mesmo com o departamento fechado.
            const open = isOpen(d);
            const listId = `depto-${d.replace(/\W+/g, "-")}`;
            return (
              <div key={d} className="py-1.5">
                <button
                  type="button"
                  onClick={() => toggle(d)}
                  aria-expanded={open}
                  aria-controls={listId}
                  className="flex w-full items-center justify-between rounded-[10px] px-2.5 pb-1 pt-2 text-left text-[.8rem] font-semibold text-stone hover:text-ink"
                >
                  <span>
                    {d} <span className="font-normal text-stone-light">· {depts[d].length}</span>
                  </span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform ${open ? "" : "-rotate-90"}`}
                  />
                </button>
                <div id={listId}>
                  {/* Fechado não renderiza a lista (são até centenas por departamento), só a matéria aberta. */}
                  {(open ? depts[d] : depts[d].filter((s) => s.code === activeCode)).map((s) => (
                    <SubjectLink key={s.code} s={s} active={activeCode === s.code} onClick={closeMenu} />
                  ))}
                </div>
              </div>
            );
          })}
          {(allDepts || order.length > visible.length) && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => setAllDepts(!allDepts)}
                className="flex w-full items-center gap-1.5 rounded-[10px] px-2.5 py-2 text-left text-[.8rem] font-medium text-blue-deep hover:bg-sidebar-hover"
              >
                {allDepts ? "Mostrar menos" : `Ver todos os departamentos (${order.length})`}
              </button>
            </div>
          )}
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
