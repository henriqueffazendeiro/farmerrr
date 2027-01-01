import { Anton } from 'next/font/google'
import type { CSSProperties } from 'react'
import { compactNumber, fullNumber, money } from '@/lib/format'
import { getLiveCompetitions, type LiveCompetition } from '@/lib/leaderboards/live-competitions'
import { POSTERS } from '@/lib/leaderboards/posters'
import { cn } from '@/lib/utils'
import hero from './hero.module.css'
import styles from './live-competitions.module.css'

const anton = Anton({ subsets: ['latin'], weight: '400', display: 'swap', preload: false })

/** As competições reais a decorrer, cada uma como um cartaz com ligação à página do streamer. Sem nenhuma, a secção não aparece. */
export async function LiveCompetitions() {
  const competitions = await getLiveCompetitions()
  if (!competitions.length) return null
  return (
    <section id="competicoes" aria-labelledby="competitions-title" className="scroll-mt-20 px-5 py-20 sm:px-6 sm:py-28 lg:py-32">
      <h2 id="competitions-title" className="reveal text-center text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
        Descobre competições.
        <span className={cn(hero.two, 'block')}>Em andamento.</span>
      </h2>
      <ul className={cn(styles.posters, 'reveal mt-14 sm:mt-20')}>
        {competitions.map(competition => <li key={competition.slug}><Poster competition={competition} /></li>)}
      </ul>
    </section>
  )
}

function Poster({ competition: { slug, name, prizeCents, currency, clippers, clips, views } }: { competition: LiveCompetition }) {
  const { background, ink, nameSize, photo } = POSTERS[slug]
  return (
    <a href={`/${slug}`} data-full-page className={styles.link}>
      <div className={styles.poster} style={{ '--background': background, '--ink': ink, '--name-size': `${nameSize}cqw` } as CSSProperties}>
        <h3 className={cn(styles.name, anton.className)}>{name}</h3>
        {/* A pessoa fica à frente do nome. */}
        {photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={photo.src} alt="" loading="lazy" draggable={false} className={cn(styles.person, styles.photo)}
              style={{ '--top': `${photo.top}cqw`, '--height': `${photo.height}cqw`, '--center': `${-photo.center}%` } as CSSProperties} />
          : <svg viewBox="0 18 300 312" preserveAspectRatio="xMidYMax meet" aria-hidden="true" className={styles.person}>
            <path d="M150 20c-41 0-66 31-66 74 0 31 12 60 32 76v25c0 11-7 18-18 22l-46 17C17 247 0 274 0 312v18h300v-18c0-38-17-65-52-78l-46-17c-11-4-18-11-18-22v-25c20-16 32-45 32-76 0-43-25-74-66-74Z" />
          </svg>}
        <dl className={styles.info}>
          <div className={styles.prize}>
            <dt>Em prémios</dt>
            <dd className={cn('nums', anton.className)}>{prizeCents === null ? 'Surpresa' : money(prizeCents, currency)}</dd>
          </div>
          {/* Só ao passar o rato (ou com o teclado); nos ecrãs táteis estão sempre à vista. */}
          <div className={styles.more}>
            <div className={styles.stats}>
              <Stat label="Clippers" value={fullNumber(clippers)} />
              <Stat label="Clips" value={fullNumber(clips)} />
              <Stat label="Views" value={compactNumber(views)} />
            </div>
          </div>
        </dl>
      </div>
    </a>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd className="nums">{value}</dd></div>
}
