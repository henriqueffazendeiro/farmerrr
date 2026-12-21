import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { SiteAnalytics } from '@/components/site-analytics'

// A marca e o resto do site estão afinados ao Inter: carregá-lo aqui evita
// depender de o tipo de letra estar instalado na máquina de quem visita.
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' })

const SITE_DESCRIPTION = 'Junta os teus clippers numa competição onde cada view conta — e revive tudo num Recap feito para a tua stream.'

export const metadata: Metadata = {
  verification: {
    google: 'VARWrJzusArtX5X_JXhmNAfglOo2tc54pKdrQbXnov0',
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  title: {
    default: 'farmerrr — Repercute. Recebe. Reage.',
    template: '%s · farmerrr',
  },
  // Descrição única do site: igual em todas as páginas e nas pré-visualizações de links (TikTok, WhatsApp, etc.).
  description: SITE_DESCRIPTION,
  openGraph: {
    description: SITE_DESCRIPTION,
    type: 'website',
    siteName: 'farmerrr',
    locale: 'pt_PT',
    images: [{ url: '/og-image.png?v=4', width: 1200, height: 630, alt: 'farmerrr — Repercute. Recebe. Reage.' }],
  },
  twitter: {
    card: 'summary_large_image',
    description: SITE_DESCRIPTION,
    images: ['/og-image.png?v=4'],
  },
}

export const viewport: Viewport = {
  themeColor: '#08080a',
  colorScheme: 'dark',
}

export default function RootLayout({ children, panel }: { children: React.ReactNode; panel: React.ReactNode }) {
  return (
    <html lang="pt-PT" className={inter.variable}>
      <body className="min-h-dvh antialiased">{children}{panel}<SiteAnalytics /></body>
    </html>
  )
}
