"use client";

import type { CSSProperties, ReactNode } from "react";
import { useUI } from "@/store/useUI";
import { SIDEBAR_COLLAPSED } from "@/lib/sidebar";
import SidebarLeft from "@/components/SidebarLeft";
import SidebarRight from "@/components/SidebarRight";
import SidebarResizer from "@/components/SidebarResizer";
import MainContent from "@/components/MainContent";

/** Grade da página: a largura do menu esquerdo vem da variável --sidebar-w (minimizado, ajustado ou padrão). */
export default function AppShell({ children }: { children: ReactNode }) {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const width = useUI((s) => s.sidebarWidth);
  const resizing = useUI((s) => s.sidebarResizing);
  const w = collapsed ? SIDEBAR_COLLAPSED : width;

  return (
    <div
      style={{ "--sidebar-w": `${w}px` } as CSSProperties}
      className={`grid grid-cols-1 items-start min-[761px]:grid-cols-[var(--sidebar-w)_minmax(0,1fr)] min-[1081px]:grid-cols-[var(--sidebar-w)_minmax(0,1fr)_320px] ${
        resizing ? "" : "min-[761px]:transition-[grid-template-columns] min-[761px]:duration-200"
      }`}
    >
      <SidebarLeft />
      <div className="min-w-0 px-4 pb-[70px] pt-4 min-[761px]:px-8 min-[761px]:pb-20 min-[761px]:pt-6">
        <div className="mx-auto max-w-[760px]">
          <MainContent>{children}</MainContent>
        </div>
      </div>
      <SidebarRight />
      <SidebarResizer />
    </div>
  );
}
