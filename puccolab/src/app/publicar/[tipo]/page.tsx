import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublishFormScreen, type PublishKind } from "@/components/PublishScreens";

const TITLES: Record<PublishKind, string> = { material: "Enviar material", forum: "Criar fórum" };

function isKind(tipo: string): tipo is PublishKind {
  return Object.hasOwn(TITLES, tipo);
}

export async function generateMetadata({ params }: { params: Promise<{ tipo: string }> }): Promise<Metadata> {
  const { tipo } = await params;
  return { title: isKind(tipo) ? `${TITLES[tipo]} — PUColab` : "PUColab" };
}

export default async function Page({ params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  if (!isKind(tipo)) notFound();
  return <PublishFormScreen kind={tipo} />;
}
