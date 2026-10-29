"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut, Menu, Plus, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";

export default function Topbar() {
  const { searchQuery, setSearch, menuOpen, setMenuOpen, openModal, resetNav, showToast, hydrated } = useUI();
  const user = useStore((s) => s.user);
  const router = useRouter();
  const [publishOpen, setPublishOpen] = useState(false);
  const publishRef = useRef<HTMLDivElement>(null);

  // Fecha o menu "Publicar" (celular) ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!publishOpen) return;
    const onDown = (e: PointerEvent) => !publishRef.current?.contains(e.target as Node) && setPublishOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPublishOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [publishOpen]);

  function open(m: "upload" | "forum") {
    setPublishOpen(false);
    if (user) return openModal(m);
    showToast("Entre na sua conta para publicar.");
    router.push("/login");
  }

  async function logout() {
    await createClient().auth.signOut();
    showToast("Você saiu da conta.");
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-80 border-b border-rule bg-white">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-4 px-4 py-3 min-[761px]:px-5">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Abrir menu de matérias"
          className="inline-flex p-1 text-ink min-[761px]:hidden"
        >
          <Menu size={20} />
        </button>

        <Link href="/" onClick={resetNav} aria-label="Ir para o início" className="flex items-center gap-[9px] py-0.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[7px] bg-blue-deep font-mono text-[.8rem] font-semibold text-white">
            PL
          </span>
          <span className="font-display text-[1.2rem] font-bold tracking-[-.01em] text-blue-deep">PUColab</span>
        </Link>

        <div className="order-5 flex min-w-40 flex-[1_1_100%] items-center gap-2 rounded-lg border border-rule bg-paper px-3 py-2 sm:order-2 sm:flex-[1_1_260px]">
          <Search size={16} className="shrink-0 text-stone-light" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por matéria, código ou título..."
            className="w-full bg-transparent text-[.92rem] outline-none"
          />
        </div>

        <div className="order-3 ml-auto flex gap-2">
          <button type="button" onClick={() => open("upload")} className="btn btn-primary max-sm:hidden">
            <Plus size={14} strokeWidth={2.4} />
            Enviar material
          </button>
          <button type="button" onClick={() => open("forum")} className="btn btn-secondary max-sm:hidden">
            <Plus size={14} strokeWidth={2.4} />
            Criar fórum
          </button>

          {/* No celular, um botão só: dois "+" iguais não diziam qual era qual. */}
          <div ref={publishRef} className="relative sm:hidden">
            <button
              type="button"
              onClick={() => setPublishOpen(!publishOpen)}
              aria-expanded={publishOpen}
              aria-haspopup="menu"
              className="btn btn-primary"
            >
              Publicar <ChevronDown size={14} />
            </button>
            {publishOpen && (
              <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-90 w-48 rounded-lg border border-rule bg-white p-1 shadow-card">
                <button type="button" role="menuitem" onClick={() => open("upload")} className="block w-full rounded-md px-3 py-2.5 text-left text-[.9rem] hover:bg-paper">
                  Enviar material
                </button>
                <button type="button" role="menuitem" onClick={() => open("forum")} className="block w-full rounded-md px-3 py-2.5 text-left text-[.9rem] hover:bg-paper">
                  Criar fórum
                </button>
              </div>
            )}
          </div>
          {hydrated &&
            (user ? (
              <button type="button" onClick={logout} title={`Sair (${user.displayName})`} aria-label={`Sair (${user.displayName})`} className="btn btn-ghost">
                <span className="hidden max-w-[120px] truncate lg:inline">{user.displayName}</span>
                <LogOut size={14} />
              </button>
            ) : (
              <Link href="/login" className="btn btn-ghost">
                Entrar
              </Link>
            ))}
        </div>
      </div>
    </header>
  );
}
