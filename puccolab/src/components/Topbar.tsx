"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isBarePage } from "@/lib/routes";
import { Plus, User } from "lucide-react";
import MenuIcon from "@/components/MenuIcon";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import SearchBox from "@/components/SearchBox";
import ThemeToggle from "@/components/ThemeToggle";
import ProfileMenu from "@/components/ProfileMenu";
import NotificationBell from "@/components/NotificationBell";

export default function Topbar() {
  const { menuOpen, setMenuOpen, resetNav, showToast, hydrated, openPublish, sidebarCollapsed, toggleSidebar } = useUI();
  const user = useStore((s) => s.user);
  const router = useRouter();
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);

  // Altura do topo em --header-h: no celular a gaveta do menu abre logo abaixo dele, para o
  // botão de três barras continuar visível (virando X) e fechar a gaveta.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  async function logout() {
    await createClient().auth.signOut();
    showToast("Você saiu da conta.");
    router.push("/");
  }

  // Tela cheia (cadastro): sem o topo.
  if (isBarePage(pathname)) return null;

  return (
    <header ref={headerRef} className="sticky top-0 z-[220] border-b border-rule bg-paper min-[761px]:z-80 min-[761px]:h-16">
      {/* Largura total: logo colada à esquerda e ações coladas à direita, como em sites normais.
          No computador a altura é fixa em 64px (h-16): os menus laterais se posicionam por ela (top-16). */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3 sm:gap-x-4 min-[761px]:h-full min-[761px]:flex-nowrap min-[761px]:px-5 min-[761px]:py-0">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label={menuOpen ? "Fechar menu de matérias" : "Abrir menu de matérias"}
          aria-expanded={menuOpen}
          className="group inline-flex rounded-xl p-1.5 text-ink transition-transform hover:bg-chip focus-visible:bg-chip focus-visible:outline-none active:scale-90 min-[761px]:hidden"
        >
          <MenuIcon open={menuOpen} animate={hydrated} />
        </button>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Minimizar menu lateral"}
          title={sidebarCollapsed ? "Expandir menu lateral" : "Minimizar menu lateral"}
          aria-expanded={!sidebarCollapsed}
          className="group hidden rounded-xl p-2 text-ink transition-transform hover:bg-chip focus-visible:bg-chip focus-visible:outline-none active:scale-90 min-[761px]:inline-flex"
        >
          {/* Menu aberto: X (minimizar). Minimizado: três barras (expandir). */}
          <MenuIcon open={!sidebarCollapsed} animate={hydrated} />
        </button>

        <Link href="/" onClick={resetNav} aria-label="Ir para o início" className="flex items-center gap-[9px] py-0.5">
          <span className="flex size-[32px] shrink-0 items-center justify-center rounded-[10px] bg-blue font-mono text-[.8rem] font-semibold text-white">
            PUC
          </span>
          <span className="font-display text-[1.2rem] font-bold tracking-[-.01em] text-blue-deep">PUColab</span>
        </Link>

        <SearchBox />

        <div className="order-3 ml-auto flex items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={() => openPublish()} aria-haspopup="dialog" className="btn btn-primary">
            <Plus size={14} strokeWidth={2.4} />
            Publicar
          </button>
          {hydrated && user && <NotificationBell />}
          <ThemeToggle />
          {hydrated &&
            (user ? (
              <ProfileMenu user={user} onLogout={logout} />
            ) : (
              <Link href="/login" aria-label="Entrar" className="btn btn-ghost">
                <User size={15} />
                <span className="max-sm:hidden">Entrar</span>
              </Link>
            ))}
        </div>
      </div>
    </header>
  );
}
