import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import Topbar from "@/components/Topbar";
import AppShell from "@/components/AppShell";
import Providers from "@/components/Providers";
import PublishDialog from "@/components/PublishDialog";
import EventDialog from "@/components/EventDialog";
import { THEME_KEY } from "@/lib/theme";
import { SIDEBAR_BOOT_SCRIPT } from "@/lib/sidebar";

const body = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: "PUColab — Materiais e Fóruns da PUC",
  description: "Materiais de estudo e fóruns por disciplina, feitos por estudantes da PUC.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      className={`${body.variable} ${mono.variable}`}
      // Os scripts abaixo mexem no <html> (tema e menu) antes do React; sem isto o React acusa diferença.
      suppressHydrationWarning
    >
      <head>
        {/* Aplica o tema salvo antes da primeira pintura, para não piscar branco no escuro. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
        {/* Largura e estado (minimizado) do menu esquerdo antes da primeira pintura, sem "salto". */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT_SCRIPT }} />
      </head>
      <body>
        <Providers />
        <Topbar />
        <AppShell>{children}</AppShell>
        <PublishDialog />
        <EventDialog />
      </body>
    </html>
  );
}
