import type { Metadata } from "next";
import SignupForm from "@/components/SignupForm";
import { safeNext } from "@/lib/utils";

export const metadata: Metadata = { title: "Criar conta — PUColab" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <SignupForm next={safeNext(next)} />;
}
