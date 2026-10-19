import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'PUColab — Materiais e Fóruns da PUC',
  description:
    'Plataforma onde alunos compartilham materiais de estudo e abrem fóruns de dúvidas, organizados por disciplina.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Work+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
