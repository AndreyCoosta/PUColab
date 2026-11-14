"use client";

import { useEffect, useRef, useState } from "react";
import { Award, ChevronDown, LogOut, User } from "lucide-react";
import type { Profile } from "@/lib/types";
import { isActive } from "@/lib/account";
import { HONOR_RULES, useStore } from "@/store/useStore";
import AccountStatusCard from "@/components/AccountStatusCard";
import { createClient } from "@/lib/supabase/client";

/** Resposta de my_honor() (0020_pontos_de_honra): os pontos e de onde vêm. */
type Honor = {
  points: number;
  publications: number;
  comments: number;
  publication_votes: number;
  comment_votes: number;
  confirmed_reports: number;
};

/** De onde vêm os pontos: uma linha por regra, com quanto cada uma rendeu. */
function honorLines(h: Honor) {
  const R = HONOR_RULES;
  const plural = (n: number, one: string, many: string) => `${n} ${Math.abs(n) === 1 ? one : many}`;
  return [
    { label: plural(h.publications, "publicação", "publicações"), rule: `+${R.publication} cada`, total: h.publications * R.publication },
    { label: plural(h.comments, "comentário", "comentários"), rule: `+${R.comment} cada`, total: h.comments * R.comment },
    { label: `Votos nas publicações: ${h.publication_votes}`, rule: `+${R.publicationVote} por upvote`, total: h.publication_votes * R.publicationVote },
    { label: `Votos nos comentários: ${h.comment_votes}`, rule: `+${R.commentVote} por upvote`, total: h.comment_votes * R.commentVote },
    ...(h.confirmed_reports
      ? [{ label: plural(h.confirmed_reports, "denúncia confirmada", "denúncias confirmadas"), rule: `${R.confirmedReport} cada`, total: h.confirmed_reports * R.confirmedReport }]
      : []),
  ];
}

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

/** Botão de perfil no topo: avatar + nome, com menu (nome, aviso de punição com "i" para os detalhes, e Sair). */
export default function ProfileMenu({ user, onLogout }: { user: Profile; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [honor, setHonor] = useState<Honor | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const account = useStore((s) => s.account);
  const restricted = isActive(account) ? account.kind : null;

  // Pontos frescos a cada vez que o menu abre (mudam com os votos da turma).
  useEffect(() => {
    if (!open) return;
    let alive = true;
    createClient()
      .rpc("my_honor")
      .then(({ data }) => alive && data && setHonor(data as Honor));
    return () => {
      alive = false;
    };
  }, [open]);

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
          {honor && (
            <div className="border-t border-rule px-4 py-3">
              <p className="flex items-center gap-1.5 text-[.9rem] font-semibold text-gold-deep">
                <Award size={16} aria-hidden /> {honor.points} {honor.points === 1 ? "ponto" : "pontos"} de honra
              </p>
              <p className="mt-0.5 text-[.75rem] text-stone">Aparecem ao lado do seu nome e mostram à turma que dá para confiar no que você posta.</p>
              <ul className="mt-2 space-y-1 text-[.76rem]">
                {honorLines(honor).map((l) => (
                  <li key={l.label} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1">
                      {l.label} <span className="text-stone-light">({l.rule})</span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${l.total < 0 ? "text-red-deep" : "text-ink"}`}>
                      {l.total > 0 ? `+${l.total}` : l.total}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
