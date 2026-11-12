"use client";

import { useUI } from "@/store/useUI";
import { SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN } from "@/lib/sidebar";

/** Barrinha na borda do menu esquerdo: arraste (ou use as setas) para ajustar a largura; duplo clique volta ao padrão. */
export default function SidebarResizer() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const width = useUI((s) => s.sidebarWidth);
  const resizing = useUI((s) => s.sidebarResizing);
  const setWidth = useUI((s) => s.setSidebarWidth);
  const setResizing = useUI((s) => s.setSidebarResizing);
  if (collapsed) return null;

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Ajustar largura do menu lateral"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setResizing(true);
      }}
      onPointerMove={(e) => resizing && setWidth(e.clientX, false)}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        setResizing(false);
      }}
      // Arraste interrompido (troca de janela, toque cancelado): sem isto o modo "arrastando"
      // ficava ligado e o menu mudava de largura só com o mouse passando por cima.
      onPointerCancel={() => setResizing(false)}
      onLostPointerCapture={() => setResizing(false)}
      onDoubleClick={() => setWidth(SIDEBAR_DEFAULT)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setWidth(width - 16);
        else if (e.key === "ArrowRight") setWidth(width + 16);
        else if (e.key === "Home") setWidth(SIDEBAR_DEFAULT);
        else return;
        e.preventDefault();
      }}
      style={{ left: "var(--sidebar-w)" }}
      className="rail-hide group fixed bottom-0 top-16 z-60 hidden w-2 -translate-x-1/2 cursor-col-resize touch-none outline-none min-[761px]:block"
    >
      <span className={`mx-auto block h-full w-0.5 transition-colors ${resizing ? "bg-blue" : "group-hover:bg-blue/50 group-focus-visible:bg-blue"}`} />
    </div>
  );
}
