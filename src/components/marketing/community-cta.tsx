import Link from 'next/link'
import { cn } from '@/lib/utils'
import hero from './hero.module.css'
import styles from './community-cta.module.css'

/** Remate da página, ao estilo do "Post tomorrow today." do slideshow.sh: título grande em dois tons e os botões do hero. */
export function CommunityCta() {
  return (
    <section id="comunidade" className={cn(styles.section, 'scroll-mt-20 px-5 pt-28 pb-28 text-center sm:px-6 sm:pt-40 sm:pb-40 lg:pt-48 lg:pb-48')} aria-labelledby="community-cta-title">
      <div className="reveal">
        <h2 id="community-cta-title" className={styles.title}>
          Começa hoje.
          <span className={cn(hero.two, 'block')}>Em menos de 1 minuto.</span>
        </h2>

        <div className="mt-10 flex flex-col items-center gap-5">
          <div className="grid w-full gap-2.5 sm:w-auto sm:grid-cols-2">
            <Link href="/entrar?seguinte=/dashboard/novo" className={cn(hero.btn, hero.primary)}>
              Começar gratuitamente
            </Link>
            <Link href={`/entrar?seguinte=${encodeURIComponent('/dashboard/subscricao')}`} className={cn(hero.btn, hero.rainbow)}>
              <span>Tornar-me membro</span>
            </Link>
          </div>
          <p className="relative z-[1] text-[13px] text-fg-subtle sm:text-sm">Leva a tua comunidade para além do chat.</p>
        </div>
      </div>
    </section>
  )
}
