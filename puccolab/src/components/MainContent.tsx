"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { FeedView } from "@/components/Views";
import { isStandalonePage } from "@/lib/routes";

/**
 * Envolve o conteúdo das páginas:
 * - só renderiza depois de carregar os dados do Supabase;
 * - com uma busca ativa, mostra os resultados no lugar da página atual (como no protótipo).
 */
export default function MainContent({ children }: { children: React.ReactNode }) {
  const hydrated = useUI((s) => s.hydrated);
  const loadError = useStore((s) => s.loadError);
  const searching = useUI((s) => s.searchQuery.trim() !== "");
  const toast = useUI((s) => s.toast);
  const pathname = usePathname();
  // Login e cadastro não dependem dos posts: abrem na hora, mesmo se o carregamento falhar.
  const standalone = isStandalonePage(pathname);

  const countPage = useUI((s) => s.countPage);
  const clearFeed = useUI((s) => s.clearFeed);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    // Fora do início, "Salvos" e a busca deixam de valer (limpa aqui, depois de a página trocar).
    if (pathname !== "/") clearFeed();
    countPage(pathname); // para o "Voltar" saber se há uma página anterior dentro do site
  }, [pathname, countPage, clearFeed]);

  return (
    <main className="min-w-0">
      {standalone ? (
        children
      ) : !hydrated ? (
        <p className="py-10 text-center text-[.9rem] text-stone-light">Carregando…</p>
      ) : loadError ? (
        <p className="py-10 text-center text-[.9rem] text-red-deep">{loadError}</p>
      ) : searching ? (
        <FeedView />
      ) : (
        children
      )}
      {toast && (
        <div role="status" className="fixed bottom-[26px] left-1/2 z-400 -translate-x-1/2 rounded-[9px] bg-ink px-5 py-[11px] text-[.87rem] text-paper shadow-card">
          {toast}
        </div>
      )}
    </main>
  );
}
