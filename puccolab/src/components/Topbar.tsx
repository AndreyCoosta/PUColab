"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen, Plus, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import SearchBox from "@/components/SearchBox";
import ThemeToggle from "@/components/ThemeToggle";
import ProfileMenu from "@/components/ProfileMenu";

export default function Topbar() {
  const { menuOpen, setMenuOpen, resetNav, showToast, hydrated, openPublish, sidebarCollapsed, toggleSidebar } = useUI();
  const user = useStore((s) => s.user);
  const router = useRouter();

  async function logout() {
    await createClient().auth.signOut();
    showToast("Você saiu da conta.");
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-80 border-b border-rule bg-surface min-[761px]:h-16">
      {/* Largura total: logo colada à esquerda e ações coladas à direita, como em sites normais.
          No computador a altura é fixa em 64px (h-16): os menus laterais se posicionam por ela (top-16). */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3 sm:gap-x-4 min-[761px]:h-full min-[761px]:flex-nowrap min-[761px]:px-5 min-[761px]:py-0">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Abrir menu de matérias"
          className="inline-flex p-1 text-ink min-[761px]:hidden"
        >
          <Menu size={20} />
        </button>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Minimizar menu lateral"}
          title={sidebarCollapsed ? "Expandir menu lateral" : "Minimizar menu lateral"}
          className="hidden rounded-xl p-1.5 text-ink hover:bg-paper min-[761px]:inline-flex"
        >
          {sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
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
