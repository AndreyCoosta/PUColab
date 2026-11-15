"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, Bell, CalendarDays, CheckCheck, ChevronUp, FilePlus2, Flag, FlaskConical, Megaphone, MessageSquare, Scale, ShieldAlert, ShieldCheck } from "lucide-react";
import { showCalendarDay } from "@/store/useCalendar";
import { useNotifications } from "@/store/useNotifications";
import {
  notificationCategory,
  isAppealAlert,
  notificationHref,
  notificationText,
  type AppNotification,
  type NotificationCategory,
} from "@/lib/notifications";
import { timeAgo } from "@/lib/utils";

const ICONS = {
  platform: { Icon: Megaphone, color: "bg-blue-mist text-blue-deep", label: "PUColab" },
  comment: { Icon: MessageSquare, color: "bg-chip text-stone", label: "Comentário" },
  upvote: { Icon: ChevronUp, color: "bg-green-mist text-green-deep", label: "Upvotes" },
  comment_upvote: { Icon: ChevronUp, color: "bg-green-mist text-green-deep", label: "Upvotes" },
  report: { Icon: Flag, color: "bg-red-mist text-red-deep", label: "Denúncia" },
  comment_report: { Icon: Flag, color: "bg-red-mist text-red-deep", label: "Denúncia" },
  blocked: { Icon: ShieldAlert, color: "bg-red-mist text-red-deep", label: "Antivírus" },
  moderation: { Icon: ShieldCheck, color: "bg-chip text-stone", label: "Moderação" },
  event: { Icon: CalendarDays, color: "bg-blue-mist text-blue-deep", label: "Calendário" },
  event_reminder: { Icon: AlarmClock, color: "bg-gold-mist text-gold-deep", label: "Lembrete" },
  new_post: { Icon: FilePlus2, color: "bg-blue-mist text-blue-deep", label: "Nova publicação" },
} as const;

/** Cores por categoria: normal (azul), de admin (vermelha) e de teste (amarela). */
const CATEGORY: Record<NotificationCategory, { unread: string; chip: string | null; dot: string; border: string }> = {
  normal: { unread: "bg-blue-mist/40", chip: null, dot: "bg-blue", border: "border-l-transparent" },
  admin: { unread: "bg-red-mist/60", chip: "bg-red-mist text-red-deep", dot: "bg-red", border: "border-l-red" },
  test: { unread: "bg-gold-mist/70", chip: "bg-gold-mist text-gold-deep", dot: "bg-gold", border: "border-l-gold" },
};

function Row({ n, onOpen }: { n: AppNotification; onOpen: (n: AppNotification) => void }) {
  const { text, detail } = notificationText(n);
  const category = notificationCategory(n);
  const style = CATEGORY[category];
  // Tipo que este site ainda não conhece (ex.: criado no banco por outra branch): ícone genérico.
  const known = (ICONS as Partial<Record<string, (typeof ICONS)[keyof typeof ICONS]>>)[n.type] ?? {
    Icon: Bell,
    color: "bg-chip text-stone",
    label: "PUColab",
  };
  // Apelo novo (só admins): mesmo tipo dos avisos da moderação, mas com ícone e nome próprios.
  const base = isAppealAlert(n) ? { Icon: Scale, color: "bg-red-mist text-red-deep", label: "Apelo" } : known;
  const { Icon, color, label } = category === "test" ? { ...base, color: "bg-gold-mist text-gold-deep" } : base;
  // Mensagem da plataforma sempre abre (janela com o texto inteiro).
  const clickable = n.type === "platform" || notificationHref(n) !== null || n.event !== null || !n.read;
  const tag = category === "test" ? "Teste" : category === "admin" ? `Admin · ${label}` : n.type === "platform" ? label : null;
  return (
    <li>
      <button
        type="button"
        role="menuitem"
        onClick={() => onOpen(n)}
        disabled={!clickable}
        className={`flex w-full gap-3 border-l-[3px] px-4 py-3 text-left transition-colors enabled:hover:bg-paper ${style.border} ${n.read ? "" : style.unread}`}
      >
        <span aria-hidden className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${color}`}>
          {category === "test" && n.type === "platform" ? (
            <FlaskConical size={16} />
          ) : (
            <Icon size={16} strokeWidth={n.type === "upvote" || n.type === "comment_upvote" ? 2.6 : 2} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          {tag && (
            <span
              className={`mb-1 inline-block rounded px-1.5 py-px text-[.66rem] font-semibold uppercase tracking-wide ${
                style.chip ?? "px-0 text-blue-deep"
              }`}
            >
              {tag}
            </span>
          )}
          <span className={`block text-[.87rem] leading-snug ${n.read ? "text-stone" : "font-medium text-ink"}`}>{text}</span>
          {detail && <span className="mt-0.5 block text-[.8rem] leading-snug text-stone">{detail}</span>}
          <span className="mt-1 block text-[.74rem] text-stone-light">{timeAgo(n.date)}</span>
        </span>
        {!n.read && <span aria-label="Não lida" className={`mt-2 size-2 shrink-0 rounded-full ${style.dot}`} />}
      </button>
    </li>
  );
}

/** Sino do topo: número de não lidas e a lista das notificações mais recentes. */
export default function NotificationBell() {
  const { list, unread, loaded, failed, load, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  /** Mensagem da plataforma aberta na janela (texto inteiro). */
  const [message, setMessage] = useState<AppNotification | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    void load(); // ao abrir, garante a lista mais recente mesmo se o tempo real cair
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, load]);

  function openNotification(n: AppNotification) {
    void markRead(n.id);
    const href = notificationHref(n);
    // Evento do calendário: abre o calendário no dia dele.
    if (n.event) {
      setOpen(false);
      showCalendarDay(n.eventDate ? new Date(`${n.eventDate}T12:00:00`) : new Date(n.event.startsAt));
      return;
    }
    if (n.type === "platform") {
      setOpen(false);
      setMessage(n);
      return;
    }
    if (href) {
      setOpen(false);
      router.push(href);
    }
  }

  const badge = unread > 9 ? "9+" : String(unread);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={unread ? `Notificações (${unread} não lidas)` : "Notificações"}
        title="Notificações"
        className="relative flex size-10 items-center justify-center rounded-xl text-ink hover:bg-chip"
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-red px-1 font-mono text-[.66rem] font-semibold leading-none text-white ring-2 ring-paper">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notificações"
          className="z-90 flex flex-col overflow-hidden rounded-xl border border-rule bg-surface shadow-card max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(var(--header-h,64px)+8px)] sm:absolute sm:right-0 sm:top-[calc(100%+8px)] sm:w-[380px]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
            <p className="font-semibold">Notificações</p>
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={unread === 0}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[.8rem] font-medium text-blue-deep hover:bg-blue-mist disabled:pointer-events-none disabled:opacity-40"
            >
              <CheckCheck size={15} /> Marcar todas como lidas
            </button>
          </div>
          {!loaded ? (
            <p className="px-4 py-8 text-center text-[.87rem] text-stone-light">Carregando…</p>
          ) : failed && list.length === 0 ? (
            <div className="px-4 py-7 text-center">
              <p className="text-[.87rem] text-stone">Não foi possível carregar as notificações.</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2.5 rounded-lg px-3 py-1.5 text-[.82rem] font-medium text-blue-deep hover:bg-blue-mist"
              >
                Tentar de novo
              </button>
            </div>
          ) : list.length === 0 ? (
            <p className="px-4 py-8 text-center text-[.87rem] text-stone-light">Nenhuma notificação por enquanto.</p>
          ) : (
            <ul className="max-h-[min(440px,65vh)] divide-y divide-rule overflow-y-auto">
              {list.map((n) => (
                <Row key={n.id} n={n} onOpen={openNotification} />
              ))}
            </ul>
          )}
        </div>
      )}
      {message && <MessageDialog n={message} onClose={() => setMessage(null)} />}
    </div>
  );
}

/** Mensagem da plataforma inteira (no sino ela aparece cortada). Esc ou clique fora fecham. */
function MessageDialog({ n, onClose }: { n: AppNotification; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const test = notificationCategory(n) === "test";
  return (
    <div className="fixed inset-0 z-400 flex items-center justify-center bg-[rgba(10,12,16,.55)] px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="message-title" className="w-full max-w-[480px] animate-fade-up rounded-2xl border border-rule bg-surface p-6 shadow-card">
        <span className={`mb-2 inline-block rounded px-1.5 py-px text-[.68rem] font-semibold uppercase tracking-wide ${test ? "bg-gold-mist text-gold-deep" : "text-blue-deep"}`}>
          {test ? "Teste · PUColab" : "PUColab"}
        </span>
        <h2 id="message-title" className="text-[1.2rem] font-semibold leading-snug">{n.title ?? "Mensagem da plataforma"}</h2>
        {n.body && <p className="mt-2 whitespace-pre-wrap text-[.92rem] leading-relaxed text-stone">{n.body}</p>}
        <p className="mt-3 text-[.76rem] text-stone-light">{timeAgo(n.date)}</p>
        <button ref={closeRef} type="button" onClick={onClose} className="btn btn-primary mt-5 w-full justify-center">
          Fechar
        </button>
      </div>
    </div>
  );
}
