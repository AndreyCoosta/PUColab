import type { Metadata } from "next";
import AdminGate from "@/components/admin/AdminGate";
import AdminPanel, { type AdminTab } from "@/components/admin/AdminPanel";

export const metadata: Metadata = { title: "Painel de controle — PUColab" };

const TABS: AdminTab[] = ["geral", "denuncias", "apelos", "conteudo", "historico", "notificar"];
const UUID = /^[0-9a-f-]{36}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; alvo?: string; item?: string }> }) {
  const { aba, alvo, item } = await searchParams;
  // Link de notificação: alvo = post/comentário denunciado; item = material bloqueado.
  const focus = [alvo, item].find((v) => v && UUID.test(v));
  const tab = TABS.includes(aba as AdminTab) ? (aba as AdminTab) : "geral";
  return (
    <AdminGate>
      <AdminPanel initialTab={tab} focus={focus} />
    </AdminGate>
  );
}
