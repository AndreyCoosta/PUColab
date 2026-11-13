import type { Metadata } from "next";
import Flowchart from "@/components/Flowchart";

export const metadata: Metadata = { title: "Fluxograma — PUColab" };

export default function Page() {
  return <Flowchart />;
}
