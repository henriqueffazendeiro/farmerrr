import { LiveCompetitions } from '@/components/marketing/live-competitions'
import { CinemaShowcase } from '@/components/marketing/cinema-showcase'
import { ClipperShowcase } from '@/components/marketing/clipper-showcase'
import { EcosystemStrip } from '@/components/marketing/ecosystem-strip'
import { InteractiveDemo } from '@/components/marketing/interactive-demo'
import { FaqSection } from '@/components/marketing/faq-section'
import { CommunityCta } from '@/components/marketing/community-cta'
import { ValidShowcase } from '@/components/marketing/valid-showcase'
import type { CSSProperties } from 'react'
import Link from 'next/link'
import { PricingCards } from '@/components/marketing/pricing-cards'
import { Users } from 'lucide-react'
import { HeroHeadline } from '@/components/marketing/hero-headline'
import { HoloBadge } from '@/components/marketing/holo-badge'
import hero from '@/components/marketing/hero.module.css'
import lines from '@/components/marketing/lines.module.css'
import { Container } from '@/components/ui/container'
import { cn } from '@/lib/utils'

/** As competições em andamento são reais: a página volta a ser gerada de 5 em 5 minutos. */
export const revalidate = 300

export default function LandingPage() {
  return (
    <>
      {/* ─── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-12 pb-12 sm:pt-20 sm:pb-20 lg:pt-[max(6.125rem,calc(33svh-10.875rem))]">
        <Container className="relative text-center">
          <div className={cn(hero.rise, 'mb-5 flex justify-center sm:mb-6')}>
            <HoloBadge>
              <Users aria-hidden="true" className="size-3.5" strokeWidth={2} />
              A construir em comunidade
            </HoloBadge>
          </div>

          <div className={cn(hero.rise, 'text-[clamp(1.75rem,2vw+1.2rem,3rem)] leading-[1.16] font-semibold tracking-[-0.035em] text-pretty max-sm:leading-[1.3]')} style={{ '--i': 1 } as CSSProperties}>
            <HeroHeadline />
          </div>

          <div className={cn(hero.rise, 'mt-6 flex flex-col items-center gap-5 sm:mt-10')} style={{ '--i': 2 } as CSSProperties}>
            <div className="grid w-full gap-2.5 sm:w-auto sm:grid-cols-2">
              <Link href="/entrar?seguinte=/dashboard/novo" className={cn(hero.btn, hero.primary)}>
                Começar gratuitamente
              </Link>
              <Link href={`/entrar?seguinte=${encodeURIComponent('/dashboard/subscricao')}`} className={cn(hero.btn, hero.rainbow)}>
                <span>Tornar-me membro</span>
              </Link>
            </div>
            <p className="relative z-[1] text-[13px] text-fg-subtle sm:text-sm">Junta os teus clippers numa competição onde cada view conta. Grátis, sem cartão.</p>
          </div>
        </Container>
      </section>

      {/* ─── Demo interativa ───────────────────────────────────────────── */}
      <InteractiveDemo />

      {/* Daqui para baixo: moldura com linhas laterais e separadores entre secções. */}
      <div className={lines.frame}>
        {/* ─── Ecossistema ───────────────────────────────────────────────── */}
        <EcosystemStrip />

        {/* ─── Exemplo de um clipper ─────────────────────────────────────── */}
        <ClipperShowcase />

        {/* ─── O que se confirma antes de um clip contar ─────────────────── */}
        <ValidShowcase />

        {/* ─── Absolute Cinema: as notas das lives ───────────────────────── */}
        <CinemaShowcase />

        {/* ─── Competições reais a decorrer ──────────────────────────────── */}
        <LiveCompetitions />

        {/* ─── Preços ───────────────────────────────────────────────────────── */}
        <section id="precos" className="scroll-mt-20 py-20 sm:py-28">
          <Container className="reveal">
            <div className="text-center">
              <h2 className="text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
                Torna-te membro.
                <br />
                <span className="text-fg-subtle">Zero taxas.</span>
              </h2>
            </div>

            <PricingCards />
          </Container>
        </section>

        <FaqSection />

        {/* ─── CTA final ────────────────────────────────────────────────────── */}
        <CommunityCta />
      </div>
    </>
  )
}
