"use client";

import { create } from "zustand";
import type { FeedFilter, FeedSort } from "@/lib/utils";

type UIState = {
  hydrated: boolean;
  searchQuery: string;
  feedFilter: FeedFilter;
  feedSort: FeedSort;
  menuOpen: boolean;
  toast: string | null;
  setHydrated: () => void;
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
  searchQuery: "",
  feedFilter: "all",
  feedSort: "hot",
  menuOpen: false,
  toast: null,
  setHydrated: () => set({ hydrated: true }),
  setSearch: (searchQuery) => set({ searchQuery }),
  setFilter: (feedFilter) => set({ feedFilter }),
  setSort: (feedSort) => set({ feedSort }),
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  showToast: (toast) => {
    set({ toast });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  resetNav: () => set({ feedFilter: "all", searchQuery: "", menuOpen: false }),
}));
