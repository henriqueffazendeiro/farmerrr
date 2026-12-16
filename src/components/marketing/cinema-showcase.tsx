'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { dateOf, dayAt, demoLives, formatCount, formatScore, scaleFor, scoreOf } from '@/components/lives/scale'
import { liveTagFor } from '@/components/lives/live-clips'
import { IosStatusIcons } from '@/components/ui/ios-status-icons'
import { compactNumber } from '@/lib/format'
import { LIVE_COVERS } from '@/lib/leaderboards/demo-covers'
import { cn } from '@/lib/utils'
import hero from './hero.module.css'
import phone from './clipper-showcase.module.css'
import styles from './cinema-showcase.module.css'

/**
 * O "Absolute Cinema" explicado em três cartões ligados entre si (como o "Your agent knows" do slideshow.sh).
 * As lives são inventadas, mas a nota sai das mesmas contas da página do streamer (lives/scale). Escolher uma live muda a do telemóvel.
 */
const MONTH = '2026-08'
const DAYS = 31
/** Seis capas chegam aqui; a página da demo usa todas. */
const COVERS = LIVE_COVERS.slice(0, 6)
/** Folga às quartas e domingos, live nos outros dias todos. */
const isDayOff = (date: string) => [0, 3].includes(dateOf(date).getDay())
/** Dias sem live nos dados da demo, preenchidos com as lives que calhavam numa folga. */
const MOVED: Record<string, string> = { [`${MONTH}-05`]: `${MONTH}-21`, [`${MONTH}-12`]: `${MONTH}-10`, [`${MONTH}-19`]: `${MONTH}-01`, [`${MONTH}-26`]: `${MONTH}-06` }
/** As duas lives perfeitas: muitos votos, todos 10, e os melhores clips do mês. A primeira é a que aparece ao abrir. */
const PERFECT = [`${MONTH}-21`, `${MONTH}-08`]
const LIVES = demoLives()
  .filter(live => live.date.startsWith(MONTH))
  .map(live => ({ ...live, date: MOVED[live.date] ?? live.date }))
  .filter(live => !isDayOff(live.date))
  .sort((a, b) => a.date.localeCompare(b.date))
  // Médias mais afastadas do que as da demo, para se ver a escala toda.
  .map((live, index) => ({ ...live, day: Number(live.date.slice(8)), clipTotal: 45 - ((Math.abs(Number(live.date.slice(8)) - 21) * 7) % 29), count: 4 + (live.count % 9), average: Math.max(1, Math.min(10, 8 + (live.average - 8) * 3)), ...COVERS[index % COVERS.length], index,
    viewers: formatCount(1200 + ((index * 737) % 4100)),
    ...(PERFECT.includes(live.date) ? { count: 400, average: 10, performance: 1 } : {}) }))

/** Os quatro clips mais vistos de uma live, do terceiro cartão: as views de cada um face às do primeiro. */
/** Capas de clips do Adin Ross no TikTok (@adin_clip), recortadas em quadrado e guardadas em public/demo/cinema. */
const CLIP_COVERS = 6
const SHARES = [1, 0.64, 0.41, 0.27]
const topClips = (live: (typeof LIVES)[number]) => {
  const best = 3 * Math.max(...live.clips!.map(clip => clip.views))
  return SHARES.map((share, index) => ({ share, views: Math.round(best * share), image: `/demo/cinema/clip-${((live.index + 4 + index) % CLIP_COVERS) + 1}.webp` }))
}

/** As duas hashtags a flutuar: sítio, cor e que live (a escolhida e a seguinte). */
const TAGS = [['top-[14%] -left-1', '#a78bfa', 0], ['top-[64%] -right-1', '#5cb3ff', 1]] as const

/** Chat inventado da live no telemóvel, com as cores de nomes da Twitch. */
const CHAT = [
  ['ritinha_', '#c2187a', 'ISTO É CINEMA'],
  ['zé_clips', '#0b6bcb', 'clipem isto já'],
  ['nokas', '#0a7d3c', 'KEKW'],
  ['tiagomf', '#b35c00', 'melhor live do mês'],
  ['duarte77', '#6f35d6', '10 sem pensar'],
  ['marta.gg', '#d02626', 'não acredito nisto'],
  ['bifana', '#0b7a72', 'POGGERS'],
  ['leo_pt', '#8a6a00', 'vai direto para o TikTok'],
] as const

export function CinemaShowcase() {
  const [selected, setSelected] = useState(PERFECT[0])

  const live = LIVES.find(item => item.date === selected)!

  return (
    <section id="absolute-cinema" aria-labelledby="cinema-title" className="scroll-mt-20 px-5 pt-20 pb-20 sm:px-6 sm:pt-28 sm:pb-28 lg:pt-32 lg:pb-32">
      <h2 id="cinema-title" className="reveal text-center text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
        Absolute cinema?
        <span className={cn(hero.two, 'block')}>Descobre qual live correu a internet.</span>
      </h2>

      <div className="reveal mt-16 grid gap-4 sm:mt-24 lg:grid-cols-3">
        <Tile title="Cada clip encontra a sua live." text="Automaticamente.">
          <div className={styles.device}>
            <div className={styles.crop}>
              <div className={cn(phone.phone, styles.phone)} aria-hidden="true">
                <div className={cn(phone.screen, styles.screen)}>
                  <div className={phone.status}><span>9:41</span><span><IosStatusIcons /></span></div>
                  <div className={styles.app}>
                    <div className={styles.video}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={live.image} alt="" loading="lazy" draggable={false} />
                      <span className={styles.onAir}><b>LIVE</b><span className="nums">{live.viewers} a ver</span></span>
                      <i className={styles.progress} />
                    </div>
                    <div className={styles.channel}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/demo/cinema/streamer.webp" alt="" loading="lazy" draggable={false} />
                      <div className="min-w-0 flex-1">
                        <p className={styles.liveTitle}>{live.title}</p>
                        <p className={styles.liveDate}>Streamer Demo · {dateOf(live.date).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}</p>
                      </div>
                      <span className={styles.follow}>Seguir</span>
                    </div>
                    <div className={styles.chat}>
                      <div className={styles.messages}>
                        {/* Duas vezes a mesma lista, para o chat dar a volta sem salto. */}
                        {[0, 1].map(copy => <ul key={copy}>{CHAT.map(([name, color, text]) => <li key={name}><b style={{ color }}>{name}</b> {text}</li>)}</ul>)}
                      </div>
                    </div>
                  </div>
                  <span className={styles.scan} />
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/devices/iphone-17-pro-silver.webp" alt="" draggable={false} className={phone.frame} />
              </div>
            </div>
            {/* As datas que ligam os clips: a da live escolhida e a da seguinte. */}
            {TAGS.map(([place, color, offset], index) => (
              <span key={place} aria-hidden="true" className={cn(styles.pill, styles.hashtag, styles.float, 'nums', place)} style={{ '--i': index, '--tag': color } as CSSProperties}>
                {liveTagFor(LIVES[(LIVES.indexOf(live) + offset + LIVES.length) % LIVES.length].date)}
              </span>
            ))}
            <div className={styles.caption}>
              <p className="nums flex items-center justify-center gap-2 text-sm font-medium"><TikTokIcon className="size-4 shrink-0" />{live.clipTotal} clips associados a esta live</p>
            </div>
          </div>
        </Tile>

        <Tile title="O IMDb das lives." text="Cada clip conta para a nota.">
          <div className={styles.grid} role="group" aria-label="Notas das lives de exemplo, por dia">
            {Array.from({ length: 5 }, (_, week) => <span key={`s${week}`} className={styles.week} aria-hidden="true">S{week + 1}</span>)}
            {Array.from({ length: 35 }, (_, index) => {
              // Como na página do streamer: cada coluna é uma semana.
              const day = dayAt(index % 5, Math.floor(index / 5))
              if (day > DAYS) return <span key={index} />
              const item = LIVES.find(value => value.date === `${MONTH}-${String(day).padStart(2, '0')}`)
              if (!item) return <span key={index} className={styles.empty} aria-hidden="true">—</span>
              const value = scoreOf(item), color = scaleFor(value)
              return (
                <button key={index} type="button" className={cn(styles.day, 'nums')} style={{ background: color.bg, color: color.fg }}
                  aria-pressed={item.date === selected} aria-label={`Dia ${day}, ${item.title}: ${formatScore(value)}, ${color.label}`} onClick={() => setSelected(item.date)}>
                  {formatScore(value)}
                </button>
              )
            })}
          </div>
        </Tile>

        <Tile title="Revela os clips decisivos." text="Os mais vistos de cada live.">
          <ol className="grid grid-cols-2 gap-x-3 gap-y-4">
            {topClips(live).map((clip, index) => (
              <li key={index} className="min-w-0">
                <span className={styles.cover}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={clip.image} alt="" loading="lazy" draggable={false} />
                  <TikTokIcon className={styles.source} />
                </span>
                <span className={styles.views}>
                  <span className={styles.meter} aria-hidden="true"><i style={{ transform: `scaleX(${clip.share})` }} /></span>
                  <span className="nums">{compactNumber(clip.views)}<span className="sr-only"> views</span></span>
                </span>
              </li>
            ))}
          </ol>
        </Tile>
      </div>

    </section>
  )
}

export function Tile({ title, text, className, children }: { title: string; text: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn(styles.tile, className)}>
      <h3 className="text-[19px] leading-[1.28] font-medium tracking-[-0.022em] text-pretty sm:text-[21px]">
        {title} <span className="text-fg-muted">{text}</span>
      </h3>
      <div className="mt-6 flex min-h-0 flex-1 flex-col justify-end">{children}</div>
    </div>
  )
}

export function TikTokIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  )
}
