'use client'

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tile, TikTokIcon } from './cinema-showcase'
import hero from './hero.module.css'
import styles from './valid-showcase.module.css'

/**
 * Confirmar que o vídeo é do streamer antes de contar, com o desenho do "Steal like an artist" do slideshow.sh (1.º e 3.º quadrados).
 * ATENÇÃO: isto ainda não existe no sistema. O recálculo (recompute_leaderboard) conta todos os vídeos públicos do mês da
 * conta, mesmo sem o # do streamer que o manual diz ser obrigatório. Não publicar esta secção antes de isso ser verificado.
 */
const clip = (n: number) => `/demo/clips/clip-${n}.webp`
const cinema = (n: number) => `/demo/cinema/clip-${n}.webp`
/** Vídeos da mesma conta sem nada a ver com o streamer. */
const other = (n: number) => `/demo/lives/live-${n}.jpg`
/** Fila do verificador: passa de um clip ao seguinte e, no fim, recomeça. */
const QUEUE = [2, 5, 7, 8, 10].map(clip)

/** As três colunas que passam: imagem, proporção e se é do streamer. */
const COLUMNS: { speed: number; reverse?: boolean; clips: [string, string, boolean][] }[] = [
  { speed: 44, clips: [[clip(1), '4/5', true], [other(18), '3/4', false], [clip(10), '4/5', true], [other(6), '3/4', false]] },
  { speed: 52, reverse: true, clips: [[clip(5), '3/4', true], [clip(3), '4/5', true], [other(12), '3/4', false], [cinema(3), '4/5', true]] },
  { speed: 48, clips: [[other(8), '4/5', false], [clip(2), '3/4', true], [clip(6), '4/5', true], [clip(8), '3/4', true]] },
]

export function ValidShowcase() {
  return (
    <section id="clips-validos" aria-labelledby="valid-title" className="scroll-mt-20 px-5 pt-20 pb-20 sm:px-6 sm:pt-28 sm:pb-28 lg:pt-32 lg:pb-32">
      <h2 id="valid-title" className="reveal text-center text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
        Clip publicado.
        <span className={cn(hero.two, 'block')}>Clip verificado.</span>
      </h2>

      <div className="reveal mt-16 grid gap-4 sm:mt-24 lg:grid-cols-3">
        <Tile title="É mesmo um clip do streamer?" text="Confirmamos antes de somar views. Arrasta para comparar." className="lg:col-span-2">
          <Compare />
        </Tile>

        <Tile title="Só contam clips do streamer." text="Os outros vídeos da conta ficam de fora." className={styles.bleed}>
          <div className={styles.finder} aria-hidden="true">
            <p className={styles.search}><TikTokIcon className="size-4 shrink-0" />vídeos de @demo.cuts<span className={styles.caret} /></p>
            <div className={styles.wall}><div className={styles.columns}>
              {COLUMNS.map(({ speed, reverse, clips }) => (
                <div key={speed} className={cn(styles.column, reverse && styles.reverse)} style={{ '--speed': `${speed}s` } as CSSProperties}>
                  {/* Duas vezes a mesma lista, para a coluna dar a volta sem salto. */}
                  {[0, 1].map(copy => (
                    <div key={copy} className={styles.stack}>
                      {clips.map(([image, ratio, valid]) => (
                        <div key={image} className={cn(styles.item, valid ? styles.valid : styles.invalid)} style={{ aspectRatio: ratio }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image} alt="" loading="lazy" draggable={false} />
                          <span className={styles.mark}>{valid ? <Check strokeWidth={3} /> : <X strokeWidth={3} />}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div></div>
          </div>
        </Tile>
      </div>
    </section>
  )
}

/** O comparador: à esquerda o clip como foi publicado, à direita já verificado. Arrasta-se com o rato, o dedo ou as setas. */
function Compare() {
  const [position, setPosition] = useState(50)
  const [current, setCurrent] = useState(0)

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setPosition(Math.round(Math.max(0, Math.min(100, ((event.clientX - box.left) / box.width) * 100))))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const next = { ArrowLeft: position - 5, ArrowDown: position - 5, ArrowRight: position + 5, ArrowUp: position + 5, Home: 0, End: 100 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setPosition(Math.max(0, Math.min(100, next)))
  }

  return (
    <div className="relative">
      <div
        role="slider" tabIndex={0} aria-label="Comparar o clip publicado com o verificado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={position}
        className={styles.compare}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); follow(event) }}
        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event) }}
        onKeyDown={onKeyDown}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/demo/cinema/live-1.webp" alt="" loading="lazy" draggable={false} />
        <span className={styles.check}><Check strokeWidth={2.5} aria-hidden="true" />#streamer-demo</span>
        <span className={cn(styles.tag, 'right-3')}><i className={styles.brand} />Verificado</span>
        <div className={styles.before} style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/demo/cinema/live-1.webp" alt="" loading="lazy" draggable={false} />
          <span className={cn(styles.tag, 'left-3')}><TikTokIcon className="size-3.5" />Publicado</span>
        </div>
        <span className={styles.line} style={{ left: `${position}%` }}><span className={styles.handle}><i /><i /></span></span>
      </div>

      <div className={styles.status} aria-hidden="true">
        <TikTokIcon className="size-6 shrink-0" />
        <div>
          <p className="nums text-[13px] font-medium">A verificar clip {current + 1} de {QUEUE.length}</p>
          {/* Cada volta da barra é um clip verificado. */}
          <span className={styles.bar}><i onAnimationIteration={() => setCurrent(value => (value + 1) % QUEUE.length)} /></span>
        </div>
        <div className="flex gap-1 max-sm:hidden">
          {QUEUE.map((image, index) => (
            <span key={image} className={cn(styles.thumb, index > current && 'opacity-40')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="" loading="lazy" draggable={false} />
              {index < current && <span><Check strokeWidth={3} /></span>}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
