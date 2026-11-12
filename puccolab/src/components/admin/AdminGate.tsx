"use client";

import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { useStore } from "@/store/useStore";

/** Mostra o conteúdo só para admins (as funções do banco também conferem: isto é só a tela). */
export default function AdminGate({ children }: { children: React.ReactNode }) {
  const user = useStore((s) => s.user);
  if (user?.isAdmin) return <>{children}</>;
  return (
    <div className="rounded-xl border border-dashed border-rule bg-surface px-5 py-14 text-center">
      <ShieldAlert size={28} className="mx-auto text-stone-light" />
      <p className="mt-3 font-medium">Área restrita a admins.</p>
      <p className="mt-1 text-[.87rem] text-stone">
        {user ? (
          "Sua conta não tem permissão de admin."
        ) : (
          <>
            <Link href="/login?next=/admin" className="font-medium text-blue-deep underline">
              Entre na sua conta
            </Link>{" "}
            para continuar.
          </>
        )}
      </p>
    </div>
  );
}
