"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BellPlus, BookOpenCheck, Check, ChevronDown, Eye, X } from "lucide-react";
import { useStore, type SubscriptionMode } from "@/store/useStore";
import { useUI } from "@/store/useUI";

const MODES: { mode: SubscriptionMode; label: string; hint: string; Icon: typeof Eye }[] = [
  {
    mode: "cursando",
    label: "Estou cursando",
    hint: "Avisos de provas e entregas, eventos no seu calendário e novas postagens.",
    Icon: BookOpenCheck,
  },
  { mode: "interessado", label: "Tenho interesse", hint: "Só avisos de novas postagens.", Icon: Eye },
];

/**
 * Inscrição na disciplina (0028), no cabeçalho da página dela. "Estou cursando" põe a disciplina em
 * "Minhas disciplinas"; "Tenho interesse" só avisa de novas postagens. Professor só se inscreve como
 * interessado (as disciplinas que ele leciona já são dele).
 */
export default function SubscribeButton({ code }: { code: string }) {
  const user = useStore((s) => s.user);
  const cursando = useStore((s) => s.mySubjects.includes(code));
  const interessado = useStore((s) => s.follows.includes(code));
  const subscribe = useStore((s) => s.subscribe);
  const showToast = useUI((s) => s.showToast);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/materias/${code}`)}`} className="btn btn-secondary shrink-0">
        <BellPlus size={15} /> Inscrever-se
      </Link>
    );
  }

  const isProfessor = user.role === "professor";
  // Professor: as disciplinas que leciona ficam em "Minhas disciplinas"; não há o que escolher.
  if (isProfessor && cursando) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-mist px-3.5 py-[7px] text-[.85rem] font-medium text-blue-deep">
        <BookOpenCheck size={15} /> Você leciona
      </span>
    );
  }

  const current: SubscriptionMode | null = cursando ? "cursando" : interessado ? "interessado" : null;
  const options = MODES.filter((m) => !isProfessor || m.mode === "interessado");

  async function choose(mode: SubscriptionMode | null) {
    setOpen(false);
    const res = await subscribe(code, mode);
    if (!res.ok) return showToast(res.error);
    showToast(
      mode === "cursando"
        ? "Inscrito como cursando: avisos, calendário e novas postagens."
        : mode === "interessado"
          ? "Inscrito: você vai saber das novas postagens."
          : "Inscrição cancelada.",
    );
  }

  const chosen = MODES.find((m) => m.mode === current);
  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`btn ${chosen ? "btn-ghost text-blue-deep" : "btn-secondary"}`}
      >
        {chosen ? <Check size={15} /> : <BellPlus size={15} />}
        {chosen ? (chosen.mode === "cursando" ? "Cursando" : "Interessado") : "Inscrever-se"}
        <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-70 w-[290px] rounded-xl border border-rule bg-surface p-1.5 shadow-card">
          {options.map(({ mode, label, hint, Icon }) => (
            <button
              key={mode}
              type="button"
              role="menuitemradio"
              aria-checked={current === mode}
              onClick={() => void choose(mode)}
              className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-paper ${current === mode ? "bg-blue-mist/60" : ""}`}
            >
              <Icon size={16} className="mt-[2px] shrink-0 text-blue-deep" />
              <span className="min-w-0 flex-1">
                <span className="block text-[.88rem] font-medium">{label}</span>
                <span className="block text-[.76rem] text-stone">{hint}</span>
              </span>
              {current === mode && <Check size={15} className="mt-[2px] shrink-0 text-blue-deep" />}
            </button>
          ))}
          {current && (
            <button
              type="button"
              role="menuitem"
              onClick={() => void choose(null)}
              className="mt-1 flex w-full items-center gap-2.5 rounded-lg border-t border-rule px-2.5 py-2 text-left text-[.85rem] text-red-deep hover:bg-paper"
            >
              <X size={16} className="shrink-0" /> Cancelar inscrição
            </button>
          )}
        </div>
      )}
    </div>
  );
}
