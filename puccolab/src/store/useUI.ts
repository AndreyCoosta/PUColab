"use client";

import { create } from "zustand";
import type { FeedFilter, FeedSort } from "@/lib/utils";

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
  showToast: (msg: string) => void;
  /** Mesmo efeito do data-action="nav" do protótipo: limpa busca/filtro e fecha o menu. */
  resetNav: () => void;
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** Estado de interface, que não é persistido. */
export const useUI = create<UIState>()((set) => ({
  hydrated: false,
  searchText: "",
  searchQuery: "",
  feedFilter: "all",
  feedSort: "hot",
  menuOpen: false,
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
  showToast: (toast) => {
    set({ toast });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  resetNav: () => set({ feedFilter: "all", searchQuery: "", searchText: "", menuOpen: false }),
}));
