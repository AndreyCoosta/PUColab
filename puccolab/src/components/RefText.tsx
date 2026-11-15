"use client";

import Link from "next/link";
import { FileText, MessageSquare } from "lucide-react";
import { parseRefs } from "@/lib/refs";

/** Texto da descrição com as referências a outras publicações como links (ver lib/refs.ts). */
export default function RefText({ text }: { text: string }) {
  return (
    <>
      {parseRefs(text).map((part, i) =>
        "text" in part ? (
          <span key={i}>{part.text}</span>
        ) : (
          <Link
            key={i}
            href={`/${part.ref.kind}/${part.ref.id}`}
            title={part.ref.kind === "material" ? "Abrir o material citado" : "Abrir o fórum citado"}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-blue-mist px-1.5 py-[1px] align-baseline text-[.92em] font-medium text-blue-deep hover:underline"
          >
            {part.ref.kind === "material" ? <FileText size={13} aria-hidden /> : <MessageSquare size={13} aria-hidden />}
            {part.ref.title}
          </Link>
        ),
      )}
    </>
  );
}
