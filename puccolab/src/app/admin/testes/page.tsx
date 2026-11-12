import type { Metadata } from "next";
import AdminGate from "@/components/admin/AdminGate";
import AdminTests from "@/components/admin/AdminTests";

export const metadata: Metadata = { title: "Área de testes — PUColab" };

export default function Page() {
  return (
    <AdminGate>
      <AdminTests />
    </AdminGate>
  );
}
