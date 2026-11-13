import type { Metadata } from "next";
import CompletedView from "@/components/CompletedView";

export const metadata: Metadata = { title: "Matérias já cursadas — PUColab" };

export default function Page() {
  return <CompletedView />;
}
