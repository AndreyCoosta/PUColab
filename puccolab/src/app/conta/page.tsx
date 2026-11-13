import type { Metadata } from "next";
import AccountPage from "@/components/AccountPage";

export const metadata: Metadata = { title: "Sua conta — PUColab" };

export default function Page() {
  return <AccountPage />;
}
