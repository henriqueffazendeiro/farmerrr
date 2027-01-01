'use client'

import Script from 'next/script'
import { usePathname } from 'next/navigation'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

// Páginas que correm como fonte de browser no OBS: ficam abertas horas e
// encheriam as estatísticas e as gravações do Clarity de ruído.
const IGNORED = [/^\/preview(\/|$)/, /^\/[^/]+\/stream(\/|$)/]

// Clarity corre sem cookies (consentimento recusado por defeito): grava a
// sessão de cada página, mas não junta visitas entre dias. Ver /legal/privacidade.
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID

function isIgnored(path: string) {
  return IGNORED.some((re) => re.test(path))
}

export function SiteAnalytics() {
  const pathname = usePathname() ?? '/'
  const ignored = isIgnored(pathname)

  return (
    <>
      <Analytics
        beforeSend={(event) => {
          try {
            return isIgnored(new URL(event.url).pathname) ? null : event
          } catch {
            return event
          }
        }}
      />
      {/* Velocidade das páginas para quem as visita (também sem cookies). */}
      <SpeedInsights
        beforeSend={(event) => {
          try {
            return isIgnored(new URL(event.url).pathname) ? null : event
          } catch {
            return event
          }
        }}
      />
      {CLARITY_ID && !ignored && process.env.NODE_ENV === 'production' ? (
        <Script id="ms-clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(CLARITY_ID)});clarity("consentv2",{ad_Storage:"denied",analytics_Storage:"denied"});`}
        </Script>
      ) : null}
    </>
  )
}
