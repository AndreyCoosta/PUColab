import type { Metadata } from "next";
import { PublishChooser } from "@/components/PublishScreens";

export const metadata: Metadata = { title: "Publicar — PUColab" };

export default function Page() {
  return <PublishChooser />;
}
