"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, User } from "lucide-react";
import type { Profile } from "@/lib/types";

/** Ícone de perfil: círculo com a silhueta de usuário. */
export function Avatar({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-blue-mist text-blue-deep ring-1 ring-rule"
    >
      <User size={Math.round(size * 0.55)} strokeWidth={2} />
    </span>
  );
}

/** Botão de perfil no topo: avatar + nome, com menu (nome e Sair). */
export default function ProfileMenu({ user, onLogout }: { user: Profile; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Perfil de ${user.displayName}`}
        className="flex items-center gap-2 rounded-xl border border-rule py-1 pl-1 pr-2 hover:bg-paper"
      >
        <Avatar size={30} />
        <span className="hidden max-w-[120px] truncate text-[.88rem] font-medium lg:inline">{user.displayName}</span>
        <ChevronDown size={14} className={`text-stone transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-90 w-60 overflow-hidden rounded-xl border border-rule bg-surface shadow-card">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <Avatar size={40} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.displayName}</p>
              <p className="text-[.78rem] text-stone">Sua conta</p>
            </div>
          </div>
          <div className="border-t border-rule p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[.9rem] hover:bg-paper"
            >
              <LogOut size={15} className="text-stone" /> Sair
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
