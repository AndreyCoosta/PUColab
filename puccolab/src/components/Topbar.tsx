"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, Menu, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import SearchBox from "@/components/SearchBox";
import ThemeToggle from "@/components/ThemeToggle";

export default function Topbar() {
  const { menuOpen, setMenuOpen, resetNav, showToast, hydrated, openPublish } = useUI();
  const user = useStore((s) => s.user);
  const router = useRouter();

  async function logout() {
    await createClient().auth.signOut();
    showToast("Você saiu da conta.");
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-80 border-b border-rule bg-surface">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3 sm:gap-x-4 min-[761px]:px-5">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Abrir menu de matérias"
          className="inline-flex p-1 text-ink min-[761px]:hidden"
        >
          <Menu size={20} />
        </button>

        <Link
          href="/"
          onClick={resetNav}
          aria-label="Ir para o início"
          className="flex items-center gap-[9px] py-0.5"
        >
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[7px] bg-blue font-mono text-[.8rem] font-semibold text-white">
            PUC
          </span>
          <span className="font-display text-[1.2rem] font-bold tracking-[-.01em] text-blue-deep">
            PUColab
          </span>
        </Link>

        <SearchBox />

        <div className="order-3 ml-auto flex gap-1.5 sm:gap-2">
          <button type="button" onClick={() => openPublish()} aria-haspopup="dialog" className="btn btn-primary">
            <Plus size={14} strokeWidth={2.4} />
            Publicar
          </button>
          <ThemeToggle />
          {hydrated &&
            (user ? (
              <button
                type="button"
                onClick={logout}
                title={`Sair (${user.displayName})`}
                aria-label={`Sair (${user.displayName})`}
                className="btn btn-ghost"
              >
                <span className="hidden max-w-[120px] truncate lg:inline">
                  {user.displayName}
                </span>
                <LogOut size={14} />
              </button>
            ) : (
              <Link href="/login" aria-label="Entrar" className="btn btn-ghost">
                <LogIn size={15} className="sm:hidden" />
                <span className="max-sm:hidden">Entrar</span>
              </Link>
            ))}
        </div>
      </div>
    </header>
  );
}
