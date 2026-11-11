import type { Metadata } from "next";
import { Work_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import Topbar from "@/components/Topbar";
import AppShell from "@/components/AppShell";
import Providers from "@/components/Providers";
import PublishDialog from "@/components/PublishDialog";
import { THEME_KEY } from "@/lib/theme";

const body = Work_Sans({ subsets: ["latin"], variable: "--font-work-sans" });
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
      // O script abaixo põe data-theme antes do React; sem isto o React acusa diferença.
      suppressHydrationWarning
    >
      <head>
        {/* Aplica o tema salvo antes da primeira pintura, para não piscar branco no escuro. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body>
        <Providers />
        <Topbar />
        <AppShell>{children}</AppShell>
        <PublishDialog />
      </body>
    </html>
  );
}
