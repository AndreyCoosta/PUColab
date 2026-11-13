"use client";

import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { isActive } from "@/lib/account";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { Avatar } from "@/components/ProfileMenu";
import AccountStatusCard from "@/components/AccountStatusCard";

/** Página da conta: nome e a situação perante a moderação (suspensão com temporizador, banimento). */
export default function AccountPage() {
  const user = useStore((s) => s.user);
  const account = useStore((s) => s.account);
  const hydrated = useUI((s) => s.hydrated);

  if (!hydrated) return <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>;
  if (!user) {
    return (
      <p className="rounded-xl border border-dashed border-rule bg-surface px-5 py-14 text-center text-[.9rem] text-stone">
        <Link href="/login?next=/conta" className="font-medium text-blue-deep underline">
          Entre na sua conta
        </Link>{" "}
        para ver a situação dela.
      </p>
    );
  }

  return (
    <div className="max-w-[640px]">
      <div className="mb-5 flex items-center gap-3">
        <Avatar size={44} />
        <div>
          <h1 className="text-[1.5rem] font-semibold leading-tight">{user.displayName}</h1>
          <p className="text-[.88rem] text-stone">Sua conta</p>
        </div>
      </div>
      {isActive(account) ? (
        <AccountStatusCard />
      ) : (
        <section className="flex items-start gap-3 rounded-xl border border-rule bg-surface p-5">
          <CircleCheck size={20} className="mt-0.5 shrink-0 text-green-deep" />
          <div>
            <p className="font-semibold">Conta em dia</p>
            <p className="text-[.88rem] text-stone">Nenhuma punição da moderação. Você pode publicar, comentar, votar e denunciar.</p>
          </div>
        </section>
      )}
    </div>
  );
}
