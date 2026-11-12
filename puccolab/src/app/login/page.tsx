import type { Metadata } from "next";
import LoginForm from "@/components/LoginForm";
import { safeNext } from "@/lib/utils";

export const metadata: Metadata = { title: "Entrar — PUColab" };

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; next?: string }> }) {
  const { erro, next } = await searchParams;
  return <LoginForm linkError={erro === "link"} next={safeNext(next)} />;
}
