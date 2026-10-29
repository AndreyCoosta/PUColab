import type { Metadata } from "next";
import LoginForm from "@/components/LoginForm";

export const metadata: Metadata = { title: "Entrar — PUColab" };

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; next?: string }> }) {
  const { erro, next } = await searchParams;
  // Só caminhos internos: evita usar o login para redirecionar para outro site.
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  return <LoginForm linkError={erro === "link"} next={safeNext} />;
}
