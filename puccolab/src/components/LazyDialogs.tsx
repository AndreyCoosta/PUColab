"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useUI } from "@/store/useUI";
import { useCalendar } from "@/store/useCalendar";

const loadPublish = () => import("@/components/PublishDialog");
const loadEvent = () => import("@/components/EventDialog");
const PublishDialog = dynamic(loadPublish, { ssr: false });
const EventDialog = dynamic(loadEvent, { ssr: false });

/**
 * Janelas que só abrem com um clique (publicar e evento do calendário). O código delas fica fora da
 * carga inicial do site: só entram quando abrem, e são baixadas logo depois que a página fica
 * pronta (com o navegador ocioso), para o primeiro clique não esperar.
 */
export default function LazyDialogs() {
  const publishOpen = useUI((s) => s.publish !== null);
  const eventOpen = useCalendar((s) => s.editor !== null);

  useEffect(() => {
    const preload = () => void Promise.all([loadPublish(), loadEvent()]).catch(() => {});
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(preload, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(preload, 2000);
    return () => clearTimeout(id);
  }, []);

  return (
    <>
      {publishOpen && <PublishDialog />}
      {eventOpen && <EventDialog />}
    </>
  );
}
