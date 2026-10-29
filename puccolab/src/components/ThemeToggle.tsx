"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { THEME_KEY } from "@/lib/theme";

type Theme = "light" | "dark";
const CHANGE_EVENT = "puccolab-theme-change";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Tema efetivo: o escolhido (data-theme no <html>) ou, sem escolha, o do sistema. */
function currentTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return media().matches ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const m = media();
  m.addEventListener("change", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    m.removeEventListener("change", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export default function ThemeToggle() {
  // null no servidor: ele não sabe o tema, então o ícone só aparece no cliente.
  const theme = useSyncExternalStore<Theme | null>(subscribe, currentTheme, () => null);

  function toggle() {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // navegação privada ou armazenamento bloqueado: vale só para esta visita
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  const label = theme === "dark" ? "Usar tema claro" : "Usar tema escuro";
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className="btn btn-ghost px-[10px] sm:px-[10px]">
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} className={theme ? "" : "opacity-0"} />}
    </button>
  );
}
