"use client";

import { create } from "zustand";
import type { FeedFilter, FeedSort } from "@/lib/utils";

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
