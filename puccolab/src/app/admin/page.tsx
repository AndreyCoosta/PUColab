import type { Metadata } from "next";
import AdminGate from "@/components/admin/AdminGate";
import AdminPanel, { type AdminTab } from "@/components/admin/AdminPanel";

export const metadata: Metadata = { title: "Painel de controle — PUColab" };

const TABS: AdminTab[] = ["geral", "denuncias", "conteudo", "notificar"];

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  const tab = TABS.includes(aba as AdminTab) ? (aba as AdminTab) : "geral";
  return (
    <AdminGate>
      <AdminPanel initialTab={tab} />
    </AdminGate>
  );
}
