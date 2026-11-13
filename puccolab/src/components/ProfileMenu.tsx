"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, LogOut, ShieldCheck, User } from "lucide-react";
import type { Profile } from "@/lib/types";
import { isActive } from "@/lib/account";
import { useStore } from "@/store/useStore";
import AccountStatusCard from "@/components/AccountStatusCard";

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

/** Botão de perfil no topo: avatar + nome, com menu (nome, situação da conta e Sair). */
export default function ProfileMenu({ user, onLogout }: { user: Profile; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const account = useStore((s) => s.account);
  const restricted = isActive(account) ? account.kind : null;

  useEffect(() => {
    if (!open) return;
    // Cliques na janela de detalhes da punição (aberta pelo "i") não fecham o menu.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!ref.current?.contains(t) && !t.closest?.("[data-account-info]")) setOpen(false);
    };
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
        aria-label={`Perfil de ${user.displayName}${restricted === "ban" ? " (conta banida)" : restricted ? " (conta suspensa)" : ""}`}
        className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 hover:bg-chip"
      >
        <span className="relative">
          <Avatar size={30} />
          {restricted && (
            <span
              aria-hidden
              className={`absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-surface ${restricted === "ban" ? "bg-red" : "bg-gold"}`}
            />
          )}
        </span>
        <span className="hidden max-w-[120px] truncate text-[.88rem] font-medium lg:inline">{user.displayName}</span>
        <ChevronDown size={14} className={`text-stone transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-90 w-72 overflow-hidden rounded-xl border border-rule bg-surface shadow-card">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <Avatar size={40} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.displayName}</p>
              <p className="text-[.78rem] text-stone">Sua conta</p>
            </div>
          </div>
          {restricted && (
            <div className="px-3 pb-3">
              <AccountStatusCard compact />
            </div>
          )}
          <div className="border-t border-rule p-1.5">
            {restricted && (
              <Link
                href="/conta"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[.9rem] hover:bg-paper"
              >
                <ShieldCheck size={15} className="text-stone" /> Situação da conta
              </Link>
            )}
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
