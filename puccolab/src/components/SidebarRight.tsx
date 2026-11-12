"use client";

import Calendar from "@/components/Calendar";

/** Coluna da direita: o calendário. */
export default function SidebarRight() {
  return (
    <aside className="sticky top-16 hidden max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto py-6 pr-5 min-[1081px]:flex">
      <Calendar />
    </aside>
  );
}
