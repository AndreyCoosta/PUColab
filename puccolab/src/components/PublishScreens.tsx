"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { useStore } from "@/store/useStore";
import PublishForm from "@/components/PublishForm";

export type PublishKind = "material" | "forum";

const OPTIONS: { kind: PublishKind; title: string; text: string; examples: string }[] = [
  {
    kind: "material",
    title: "Enviar material",
    text: "Compartilhe um arquivo que ajuda a estudar a matéria.",
    examples: "Resumos, provas antigas, listas resolvidas, slides e anotações de aula.",
  },
  {
    kind: "forum",
    title: "Criar fórum",
    text: "Abra uma conversa com a turma da matéria.",
    examples: "Dúvidas sobre exercícios, discussões, avisos e indicações de recursos.",
  },
];

/** Sem conta não dá para publicar: explica e manda para o login, voltando para cá depois. */
function LoginPrompt() {
  const pathname = usePathname();
  return (
    <div className="rounded-[10px] border border-rule bg-surface px-[22px] py-5">
      <p className="text-[.95rem]">Para publicar, entre na sua conta.</p>
      <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn btn-primary mt-4">
        Entrar ou criar conta
      </Link>
    </div>
  );
}

export function PublishChooser() {
  const user = useStore((s) => s.user);

  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold">O que você quer publicar?</h1>
      <p className="mb-5 text-[.9rem] text-stone">Escolha o tipo de publicação para abrir o formulário.</p>
      {user ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {OPTIONS.map((o) => (
            <Link
              key={o.kind}
              href={`/publicar/${o.kind}`}
              className="group flex flex-col rounded-[10px] border border-rule bg-surface px-5 py-[18px] hover:border-blue"
            >
              <span className="flex items-center justify-between text-[1.1rem] font-semibold group-hover:text-blue-deep">
                {o.title}
                <ArrowRight size={18} className="text-stone transition-transform group-hover:translate-x-0.5 group-hover:text-blue-deep" />
              </span>
              <span className="mt-1.5 text-[.92rem]">{o.text}</span>
              <span className="mt-2 text-[.84rem] text-stone">{o.examples}</span>
            </Link>
          ))}
        </div>
      ) : (
        <LoginPrompt />
      )}
    </>
  );
}

export function PublishFormScreen({ kind }: { kind: PublishKind }) {
  const user = useStore((s) => s.user);
  const option = OPTIONS.find((o) => o.kind === kind)!;
  const other = OPTIONS.find((o) => o.kind !== kind)!;

  return (
    <>
      <Link href="/publicar" className="mb-2.5 inline-flex items-center gap-1 py-1.5 text-[.85rem] text-stone hover:text-blue-deep">
        <ChevronLeft size={15} /> Escolher outro tipo
      </Link>
      <h1 className="mb-1 text-2xl font-semibold">{option.title}</h1>
      <p className="mb-5 text-[.9rem] text-stone">
        {option.text}{" "}
        <Link href={`/publicar/${other.kind}`} className="text-blue-deep underline">
          Quer {other.title.toLowerCase()}?
        </Link>
      </p>
      {user ? (
        <div className="max-w-[560px] rounded-[10px] border border-rule bg-surface px-[22px] pb-6 pt-5">
          {/* key: formulário limpo ao trocar de tipo */}
          <PublishForm key={kind} kind={kind} />
        </div>
      ) : (
        <LoginPrompt />
      )}
    </>
  );
}
