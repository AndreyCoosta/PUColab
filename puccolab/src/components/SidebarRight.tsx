"use client";

import { usePathname } from "next/navigation";
import { useAllSubjects } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import Calendar from "@/components/Calendar";

const widget = "rounded-xl border border-rule bg-surface p-4";
const widgetTitle = "mb-2.5 font-display text-[.95rem] font-semibold";

/** Coluna da direita: calendário e, na página de uma matéria, o quadro "Sobre". */
export default function SidebarRight() {
  const pathname = usePathname();
  const searchQuery = useUI((s) => s.searchQuery);
  const subjects = useAllSubjects();

  const onSubject = pathname.startsWith("/materias/") && !searchQuery.trim();
  const code = onSubject ? decodeURIComponent(pathname.split("/")[2] ?? "") : null;
  const subject = code ? subjects.find((s) => s.code === code) : undefined;

  return (
    <aside className="sticky top-16 hidden max-h-[calc(100vh-4rem)] flex-col gap-4 overflow-y-auto py-6 pr-5 min-[1081px]:flex">
      <Calendar />
      {onSubject && subject && (
        <div className={widget}>
          <h3 className={widgetTitle}>Sobre</h3>
          <p className="font-mono text-[1.1rem] font-semibold text-blue-deep">{subject.code}</p>
          <p>{subject.name}</p>
          <p className="mt-1 text-[.82rem] text-stone">{subject.dept}</p>
        </div>
      )}
    </aside>
  );
}
