"use client";

import { create } from "zustand";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type AppNotification,
  type NotificationSettings,
  type NotificationType,
} from "@/lib/notifications";
import type { CalendarKind, Item } from "@/lib/types";

type Row = {
  id: string;
  type: NotificationType;
  item_id: string | null;
  comment_id: string | null;
  title: string | null;
  body: string | null;
  count: number;
  read_at: string | null;
  is_test: boolean;
  updated_at: string;
  items: { title: string; kind: Item["kind"]; subjects: { name: string } | null } | null;
  comments: { body: string } | null;
  actor: { display_name: string | null } | null;
  report: { reason: string } | null;
  event_id: string | null;
  event_date: string | null;
  event: { id: string; title: string | null; kind: CalendarKind; starts_at: string; subjects: { name: string } | null } | null;
};

// notifications chega em profiles por user_id e por actor_id: o "!fk" escolhe o ator.
const COLS = `id, type, item_id, comment_id, title, body, count, read_at, is_test, updated_at,
  items(title, kind, subjects(name)), comments(body), actor:profiles!notifications_actor_id_fkey(display_name),
  report:reports!notifications_report_id_fkey(reason), event_id, event_date,
  event:calendar_events(id, title, kind, starts_at, subjects(name))`;

/** Quantas notificações a lista mostra (as mais recentes). */
const LIMIT = 30;

function toNotification(r: Row): AppNotification {
  return {
    id: r.id,
    type: r.type,
    read: r.read_at !== null,
    date: r.updated_at,
    itemId: r.item_id,
    commentId: r.comment_id,
    itemKind: r.items?.kind ?? null,
    itemTitle: r.items?.title ?? null,
    itemSubject: r.items?.subjects?.name ?? null,
    actorName: r.actor?.display_name ?? null,
    commentBody: r.comments?.body ?? null,
    title: r.title,
    body: r.body,
    count: r.count,
    reportReason: r.report?.reason ?? null,
    isTest: r.is_test,
    event: r.event
      ? { id: r.event.id, title: r.event.title, kind: r.event.kind, startsAt: r.event.starts_at, subjectName: r.event.subjects?.name ?? null }
      : null,
    eventDate: r.event_date,
  };
}

type State = {
  userId: string | null;
  list: AppNotification[];
  /** Não lidas no total (pode passar das que estão na lista). */
  unread: number;
  loaded: boolean;
  /** A última carga falhou (sem rede, ou banco sem a migração 0010). */
  failed: boolean;
  settings: NotificationSettings;
  /** Começa a acompanhar as notificações de um usuário (ou para, com null). */
  start: (userId: string | null) => void;
  load: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  /** Preferências: prontas para a tela de perfil, que ainda não existe. */
  loadSettings: () => Promise<void>;
  saveSettings: (changes: Partial<NotificationSettings>) => Promise<{ ok: boolean }>;
};

let channel: RealtimeChannel | null = null;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;

export const useNotifications = create<State>()((set, get) => ({
  userId: null,
  list: [],
  unread: 0,
  loaded: false,
  failed: false,
  settings: DEFAULT_NOTIFICATION_SETTINGS,

  start: (userId) => {
    if (userId === get().userId) return;
    const supabase = createClient();
    if (channel) {
      void supabase.removeChannel(channel);
      channel = null;
    }
    set({ userId, list: [], unread: 0, loaded: false, failed: false, settings: DEFAULT_NOTIFICATION_SETTINGS });
    if (!userId) return;

    void get().load();
    // Tempo real: qualquer mudança nas notificações deste usuário recarrega a lista
    // (agrupado: vários eventos seguidos viram uma recarga só).
    channel = supabase
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => {
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          void get().load();
          // Um aviso de suspensão/banimento (ou de retirada) muda o que a conta pode fazer.
          void useStore.getState().refreshAccount();
        }, 300);
      })
      .subscribe();
  },

  load: async () => {
    const userId = get().userId;
    if (!userId) return;
    const supabase = createClient();
    const [list, unread] = await Promise.all([
      supabase.from("notifications").select(COLS).order("updated_at", { ascending: false }).limit(LIMIT),
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    ]);
    if (get().userId !== userId) return; // trocou de conta no meio da carga
    if (list.error) {
      // Mantém o que já estava na tela; se nunca carregou, o sino mostra o erro em vez de "Carregando…".
      set({ failed: true, loaded: true });
      return;
    }
    set({
      list: (list.data as unknown as Row[]).map(toNotification),
      unread: unread.count ?? 0,
      loaded: true,
      failed: false,
    });
  },

  markRead: async (id) => {
    const target = get().list.find((n) => n.id === id);
    if (!target || target.read) return;
    set((s) => ({ list: s.list.map((n) => (n.id === id ? { ...n, read: true } : n)), unread: Math.max(0, s.unread - 1) }));
    const { error } = await createClient().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    if (error) void get().load();
  },

  markAllRead: async () => {
    if (!get().unread) return;
    set((s) => ({ list: s.list.map((n) => ({ ...n, read: true })), unread: 0 }));
    const { error } = await createClient()
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null);
    if (error) void get().load();
  },

  loadSettings: async () => {
    const userId = get().userId;
    if (!userId) return;
    const { data } = await createClient()
      .from("notification_settings")
      .select("enabled, platform, comments, upvotes, reports, events, subjects")
      .maybeSingle();
    if (get().userId === userId) set({ settings: data ?? DEFAULT_NOTIFICATION_SETTINGS });
  },

  saveSettings: async (changes) => {
    const userId = get().userId;
    if (!userId) return { ok: false };
    const settings = { ...get().settings, ...changes };
    const { error } = await createClient()
      .from("notification_settings")
      .upsert({ user_id: userId, ...settings, updated_at: new Date().toISOString() });
    if (error) return { ok: false };
    set({ settings });
    return { ok: true };
  },
}));
