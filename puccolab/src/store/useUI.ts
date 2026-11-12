"use client";

import { create } from "zustand";
import type { FeedFilter, FeedSort } from "@/lib/utils";
import { SIDEBAR_COLLAPSED_KEY, SIDEBAR_DEFAULT, SIDEBAR_WIDTH_KEY, applySidebar, clampSidebar } from "@/lib/sidebar";

/** Etapa do overlay de publicação: escolher o tipo ou preencher o formulário. */
export type PublishStep = "choose" | "material" | "forum";

type UIState = {
  hydrated: boolean;
  /** Texto na caixa de busca, enquanto a pessoa digita. */
  searchText: string;
  /** Busca confirmada (Enter): troca a página pelos resultados. */
  searchQuery: string;
  feedFilter: FeedFilter;
  feedSort: FeedSort;
  menuOpen: boolean;
  /** Menu esquerdo minimizado (só ícones), largura escolhida e arraste em andamento. */
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  sidebarResizing: boolean;
  toast: string | null;
  /** Overlay de publicação aberto (e em qual etapa), ou null. */
  publish: PublishStep | null;
  /** Formulário enviando: o overlay não fecha no meio do envio. */
  publishBusy: boolean;
  /** Formulário com algo digitado: pergunta antes de descartar ao fechar. */
  publishDirty: boolean;
  openPublish: (step?: PublishStep) => void;
  closePublish: () => void;
  setPublishBusy: (busy: boolean) => void;
  setPublishDirty: (dirty: boolean) => void;
  setHydrated: () => void;
  setSearchText: (q: string) => void;
  setSearch: (q: string) => void;
  setFilter: (f: FeedFilter) => void;
  setSort: (s: FeedSort) => void;
  setMenuOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  /** save=false durante o arraste: grava só no fim (setSidebarResizing(false)). */
  setSidebarWidth: (width: number, save?: boolean) => void;
  setSidebarResizing: (resizing: boolean) => void;
  loadSidebar: (width: number, collapsed: boolean) => void;
  showToast: (msg: string) => void;
  /** Mesmo efeito do data-action="nav" do protótipo: limpa busca/filtro e fecha o menu. */
  resetNav: () => void;
  /** Fecha o menu do celular. Links para outras páginas usam isto: o filtro e a busca do início
   * são limpos só depois que a página nova abre (MainContent), senão o início pisca antes. */
  closeMenu: () => void;
  clearFeed: () => void;
  /** Quantas páginas foram abertas dentro do site nesta aba (1 = entrou direto por um link). */
  pagesVisited: number;
  lastPath: string | null;
  countPage: (path: string) => void;
};

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // armazenamento bloqueado: vale só para esta visita
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** Estado de interface, que não é persistido. */
export const useUI = create<UIState>()((set, get) => ({
  hydrated: false,
  searchText: "",
  searchQuery: "",
  feedFilter: "all",
  feedSort: "hot",
  menuOpen: false,
  sidebarCollapsed: false,
  sidebarWidth: SIDEBAR_DEFAULT,
  sidebarResizing: false,
  toast: null,
  publish: null,
  publishBusy: false,
  publishDirty: false,
  openPublish: (step = "choose") => set({ publish: step, publishDirty: false, menuOpen: false }),
  closePublish: () => set({ publish: null, publishBusy: false, publishDirty: false }),
  setPublishBusy: (publishBusy) => set({ publishBusy }),
  setPublishDirty: (publishDirty) => set({ publishDirty }),
  setHydrated: () => set({ hydrated: true }),
  setSearchText: (searchText) => set({ searchText }),
  setSearch: (searchQuery) => set({ searchQuery, searchText: searchQuery }),
  setFilter: (feedFilter) => set({ feedFilter }),
  setSort: (feedSort) => set({ feedSort }),
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    save(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
    applySidebar(get().sidebarWidth, next);
    set({ sidebarCollapsed: next });
  },
  setSidebarWidth: (w, persist = true) => {
    const sidebarWidth = clampSidebar(w);
    if (persist) save(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    applySidebar(sidebarWidth, get().sidebarCollapsed);
    set({ sidebarWidth });
  },
  setSidebarResizing: (sidebarResizing) => {
    // Fim do arraste (soltou ou foi cancelado): grava a largura uma vez só.
    if (!sidebarResizing && get().sidebarResizing) save(SIDEBAR_WIDTH_KEY, String(get().sidebarWidth));
    set({ sidebarResizing });
  },
  loadSidebar: (width, collapsed) => {
    const sidebarWidth = clampSidebar(width);
    applySidebar(sidebarWidth, collapsed);
    set({ sidebarWidth, sidebarCollapsed: collapsed });
  },
  showToast: (toast) => {
    set({ toast });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  resetNav: () => set({ feedFilter: "all", searchQuery: "", searchText: "", menuOpen: false }),
  closeMenu: () => set({ menuOpen: false }),
  clearFeed: () => set((s) => (s.feedFilter === "all" && !s.searchQuery && !s.searchText ? s : { feedFilter: "all", searchQuery: "", searchText: "" })),
  pagesVisited: 0,
  lastPath: null,
  // Conta só quando o endereço muda: o React (modo dev) roda efeitos duas vezes.
  countPage: (path) => set((s) => (s.lastPath === path ? s : { pagesVisited: s.pagesVisited + 1, lastPath: path })),
}));
