"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, MessageSquare } from "lucide-react";
import { parseRefs } from "@/lib/refs";
import { createClient } from "@/lib/supabase/client";

/**
 * Texto da descrição com as referências a outras publicações como links (ver lib/refs.ts).
 * Publicação citada que a pessoa não pode mais ver (apagada, removida ou suspensa pela moderação)
 * aparece só com o título riscado e "indisponível", sem link para uma página vazia.
 */
export default function RefText({ text }: { text: string }) {
  const parts = useMemo(() => parseRefs(text), [text]);
  const ids = useMemo(() => [...new Set(parts.flatMap((p) => ("ref" in p ? [p.ref.id] : [])))], [parts]);
  const key = ids.join(",");
  // Quais das citadas a pessoa consegue ver (o RLS decide). Enquanto não chega, todas valem.
  const [visible, setVisible] = useState<{ key: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    createClient()
      .from("items")
      .select("id")
      .in("id", key.split(","))
      .then(({ data, error }) => {
        if (alive && !error) setVisible({ key, ids: new Set((data ?? []).map((r) => r.id as string)) });
      });
    return () => {
      alive = false;
    };
  }, [key]);

  const available = (id: string) => !visible || visible.key !== key || visible.ids.has(id);

  return (
    <>
      {parts.map((part, i) =>
        "text" in part ? (
          <span key={i}>{part.text}</span>
        ) : available(part.ref.id) ? (
          <Link
            key={i}
            href={`/${part.ref.kind}/${part.ref.id}`}
            title={part.ref.kind === "material" ? "Abrir o material citado" : "Abrir o fórum citado"}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-blue-mist px-1.5 py-[1px] align-baseline text-[.92em] font-medium text-blue-deep hover:underline"
          >
            {part.ref.kind === "material" ? <FileText size={13} aria-hidden /> : <MessageSquare size={13} aria-hidden />}
            {part.ref.title}
          </Link>
        ) : (
          <span
            key={i}
            title="Esta publicação não está mais disponível"
            className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-chip px-1.5 py-[1px] align-baseline text-[.92em] text-stone"
          >
            {part.ref.kind === "material" ? <FileText size={13} aria-hidden /> : <MessageSquare size={13} aria-hidden />}
            <span className="line-through">{part.ref.title}</span>
            <span className="text-[.85em]">(indisponível)</span>
          </span>
        ),
      )}
    </>
  );
}
