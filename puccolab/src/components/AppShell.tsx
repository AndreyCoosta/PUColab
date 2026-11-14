"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isBarePage, isWidePage } from "@/lib/routes";
import { useUI } from "@/store/useUI";
import SidebarLeft from "@/components/SidebarLeft";
import SidebarRight from "@/components/SidebarRight";
import SidebarResizer from "@/components/SidebarResizer";
import MainContent from "@/components/MainContent";

/** Grade da página: a largura do menu esquerdo vem da variável --sidebar-w, definida no <html> (ver lib/sidebar). */
export default function AppShell({ children }: { children: ReactNode }) {
  const resizing = useUI((s) => s.sidebarResizing);
  const searching = useUI((s) => s.searchQuery.trim() !== "");
  const pathname = usePathname();
  // Página larga (fluxograma): o conteúdo ocupa também a coluna do calendário. Com uma busca
  // ativa quem aparece são os resultados (ver MainContent), no formato normal.
  const wide = isWidePage(pathname) && !searching;

  // Tela cheia (cadastro): só o conteúdo, sem menus laterais.
  if (isBarePage(pathname)) {
    return (
      <div className="min-h-dvh px-4 py-8 sm:py-14">
        <MainContent>{children}</MainContent>
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-1 items-start min-[761px]:grid-cols-[var(--sidebar-w)_minmax(0,1fr)] ${
        wide ? "" : "min-[1081px]:grid-cols-[var(--sidebar-w)_minmax(0,1fr)_320px]"
      } ${resizing ? "" : "min-[761px]:transition-[grid-template-columns] min-[761px]:duration-200"}`}
    >
      <SidebarLeft />
      <div className="min-w-0 px-4 pb-[70px] pt-4 min-[761px]:px-8 min-[761px]:pb-20 min-[761px]:pt-6">
        <div className={wide ? "max-w-[1680px]" : "mx-auto max-w-[760px]"}>
          <MainContent>{children}</MainContent>
        </div>
      </div>
      {!wide && <SidebarRight />}
      <SidebarResizer />
    </div>
  );
}
