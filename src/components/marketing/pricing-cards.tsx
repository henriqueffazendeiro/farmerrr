'use client'

import Link from 'next/link'
import { useRef, type PointerEvent, type TouchEvent } from 'react'
import { BadgePercent, Clapperboard, Link2, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import styles from './pricing-cards.module.css'
import { RotatingWords } from './rotating-words'
import hero from './hero.module.css'

// A plataforma é gratuita: o único plano é a adesão de membro (sem a taxa do farmerrr sobre os prémios).
const PRICE = '200 €'

/** Vantagens exclusivas dos membros, a rodar no lado direito com o efeito do hero. */
const PERKS: { label: string; icon: LucideIcon; color: string }[] = [
  { label: '0% de taxa', icon: BadgePercent, color: '#4ade80' },
  { label: 'Domínio próprio', icon: Link2, color: '#38bdf8' },
  { label: 'farmerrr recap', icon: Clapperboard, color: '#fbbf24' },
]

const PERK_ITEMS = PERKS.map(({ label, icon: Icon, color }) => ({
  id: label,
  content: (
    <span className="flex h-[1lh] items-center gap-[0.24em] whitespace-nowrap">
      <Icon className="size-[0.84em] shrink-0" style={{ color }} strokeWidth={2.5} aria-hidden="true" />
      {label}
    </span>
  ),
}))

/** Cartão de aço que se inclina com o rato (réplica do cartão do slideshow.sh). */
function MemberCard() {
  const tiltRef = useRef<HTMLDivElement>(null)

  // Inclina o cartão para o ponto (x, y) dentro da área à volta dele, não só por cima.
  function tiltTo(area: HTMLElement, x: number, y: number) {
    const tilt = tiltRef.current
    if (!tilt) return
    const rect = area.getBoundingClientRect()
    const px = Math.min(1, Math.max(0, (x - rect.left) / rect.width))
    const py = Math.min(1, Math.max(0, (y - rect.top) / rect.height))
    tilt.style.setProperty('--rx', `${((0.5 - py) * 22).toFixed(2)}deg`)
    tilt.style.setProperty('--ry', `${((px - 0.5) * 30).toFixed(2)}deg`)
    tilt.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`)
    tilt.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`)
    tilt.dataset.live = ''
  }

  function onMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse') tiltTo(event.currentTarget, event.clientX, event.clientY)
  }

  // No telemóvel o cartão segue o dedo; ao largar volta à posição inicial. O scroll da página continua a funcionar.
  function onTouch(event: TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0]
    if (touch) tiltTo(event.currentTarget, touch.clientX, touch.clientY)
  }

  function onLeave() {
    const tilt = tiltRef.current
    if (!tilt) return
    tilt.removeAttribute('style')
    delete tilt.dataset.live
  }

  return (
    <div className={cn(styles.stage, 'min-w-0 px-2 py-8 sm:px-8 lg:py-16')} onPointerMove={onMove} onPointerLeave={(event) => event.pointerType === 'mouse' && onLeave()} onTouchStart={onTouch} onTouchMove={onTouch} onTouchEnd={onLeave} onTouchCancel={onLeave}>
      <div ref={tiltRef} className={cn(styles.tilt, 'flex w-full justify-center')}>
        <div className={cn(styles.steel, styles.sheen, 'relative flex aspect-[1.586] w-full max-w-[27rem] flex-col overflow-hidden rounded-[22px] p-5 text-left [container-type:inline-size] sm:p-7')}>
          <span className={styles.glare} />
          <p className={cn(styles.engraved, 'relative flex items-center gap-2 text-[15px] font-medium')}>
            farmerrr
            <span className="ml-auto rounded-full px-2.5 py-1 text-[12px] leading-none shadow-[inset_0_0_0_1px_rgb(0_0_0/0.16),0_1px_0_rgb(255_255_255/0.8)]">Anual</span>
          </p>
          <p className={cn(styles.engraved, 'relative mt-auto flex items-baseline gap-[2.5cqw]')}>
            <span className="nums text-[19cqw] leading-[0.85] font-medium tracking-[-0.06em]">{PRICE}</span>
            <span className="text-[4.4cqw] opacity-55">/ano</span>
          </p>
          <p className={cn(styles.engraved, 'relative mt-[5cqw] font-mono text-[3.7cqw] tracking-[0.05em]')}>FRMR-0TXA-MEMB-RO26-A1VE</p>
          <p className={cn(styles.engraved, 'relative mt-1 text-[12px] opacity-55')}>Membro · 0% de taxa nos prémios</p>
        </div>
      </div>
    </div>
  )
}

/** Secção de preço ao estilo "cartão de membro": cartão metálico, vantagens a deslizar, comparação de taxas e botão. */
export function PricingCards({ className }: { className?: string } = {}) {
  return (
    <div className={cn(styles.tile, 'mx-auto mt-14 max-w-[1080px]', className)}>
      <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <MemberCard />

        <div className="text-center md:text-left">
          <p className="text-sm font-medium tracking-[0.14em] text-fg-subtle uppercase">Como membro</p>
          <p className="mt-3 text-[clamp(1.75rem,2vw+1.2rem,3rem)] leading-[1.16] font-semibold tracking-[-0.035em]">
            <span className="sr-only">{PERKS.map((perk) => perk.label).join(', ')}</span>
            <RotatingWords items={PERK_ITEMS} align="start" className="max-md:[&>span:last-child]:justify-self-center" />
          </p>
        </div>
      </div>

      <div className="mx-auto mt-10 max-w-lg text-center">
        <div className="mx-auto w-full sm:max-w-xs">
          <Link
            // Registo (ou sessão) → Checkout do Stripe do plano anual.
            href={`/entrar?seguinte=${encodeURIComponent('/dashboard/subscricao')}`}
            // Mesmo botão (bordas e brilho) do "Tornar-me membro" do hero.
            className={cn(hero.btn, hero.btnLg, hero.rainbow, 'w-full')}
          >
            <span>Tornar-me membro · {PRICE}</span>
          </Link>
        </div>
        <p className="relative z-[1] mt-4 text-xs text-fg-subtle">Pagamento pelo Stripe. Renova todos os anos. O farmerrr continua grátis para todos.</p>
      </div>
    </div>
  )
}
