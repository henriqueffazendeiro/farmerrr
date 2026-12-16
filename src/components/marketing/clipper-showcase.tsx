'use client'

import { useEffect, useState } from 'react'
import type { DemoShowcase } from '@/app/api/demo/route'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { ClipCard } from '@/components/lives/clip-card'
import clipStyles from '@/components/lives/live-clips.module.css'
import { IosStatusIcons } from '@/components/ui/ios-status-icons'
import { compactNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import hero from './hero.module.css'
import styles from './clipper-showcase.module.css'

/**
 * A streamer-demo: no telemóvel, a página ao vivo; em cima e atrás, os totais e os clips mais vistos dela (api/demo).
 * Os clips da demo não têm imagem, por isso o fundo de cada cartão é só ilustração: capas de clips do Adin Ross
 * (TikTok @adinross e Shorts do canal dele), guardadas em public/demo/clips. Diferentes das da secção Absolute Cinema.
 */
const IMAGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const imageAt = (index: number) => `/demo/clips/clip-${IMAGES[index % IMAGES.length]}.webp`

export function ClipperShowcase() {
  const [demo, setDemo] = useState<DemoShowcase | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/demo', { signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(setDemo)
      .catch(() => {}) // Sem dados, ficam os traços e as imagens.
    return () => controller.abort()
  }, [])

  // Os mesmos quatro números e nomes da página da demo (os curtos no telemóvel, como lá).
  const stats: [string, string, string][] = [
    ['Views da comunidade', 'Views', demo ? compactNumber(demo.views) : '–'],
    ['Clips publicados', 'Clips', demo ? String(demo.clips) : '–'],
    ['Seguidores totais', 'Seguidores', demo ? compactNumber(demo.followers) : '–'],
    ['Likes nos clips', 'Likes', demo ? compactNumber(demo.likes) : '–'],
  ]
  const clips = demo?.top ?? []

  return (
    <section id="exemplo" aria-labelledby="clipper-showcase-title" className="scroll-mt-20 px-5 pt-20 pb-20 sm:px-6 sm:pt-28 sm:pb-28 lg:pt-32 lg:pb-32">
      <h2 id="clipper-showcase-title" className="reveal text-center text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
        A live acaba.
        <span className={cn(hero.two, 'block')}>Os clips continuam.</span>
      </h2>

      <dl className="reveal mt-16 grid grid-cols-2 gap-y-8 sm:mt-24 sm:grid-cols-4">
        {stats.map(([label, short, value], index) => (
          <div key={label} className={cn('flex flex-col-reverse items-center gap-2 px-4', index % 2 === 1 && 'border-l border-white/10', index === 2 && 'sm:border-l sm:border-white/10')}>
            <dt className="text-[13px] text-fg-subtle"><span className="max-sm:hidden">{label}</span><span className="sm:hidden">{short}</span></dt>
            <dd className="nums text-[34px] leading-none font-semibold tracking-[-0.04em] sm:text-[44px]">{value}</dd>
          </div>
        ))}
      </dl>

      <div className={cn(styles.stage, 'reveal mt-16 sm:mt-24')}>
        {/* A página verdadeira, só para ver: a demo com que se pode mexer está mais acima e no botão. */}
        <div className={styles.phone} aria-hidden="true">
          <div className={styles.screen}>
            <div className={styles.status}><span>9:41</span><span><IosStatusIcons /></span></div>
            <iframe src="/streamer-demo?embed=1" title="Página do Streamer Demo no telemóvel" loading="lazy" tabIndex={-1} className={styles.page} />
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/devices/iphone-17-pro-silver.webp" alt="" draggable={false} className={styles.frame} />
        </div>

        <div className={styles.rail}>
          <div className={styles.track}>
            {/* A lista aparece duas vezes para a faixa dar a volta sem salto. */}
            {[false, true].map((copy) => (
              <ul key={String(copy)} className={styles.group} aria-hidden={copy || undefined} aria-label={copy ? undefined : 'Clips mais vistos da demo este mês'}>
                {clips.length > 0
                  // O mesmo cartão do mural de clips da página do streamer.
                  ? clips.map((clip, index) => (
                    <li key={clip.id} className={cn(clipStyles.panel, styles.slot)}>
                      <ClipCard clip={{ ...clip, thumbnail: clip.thumbnail ?? imageAt(index) }} />
                    </li>
                  ))
                  : IMAGES.map((image, index) => (
                    <li key={image} className={styles.slot}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageAt(index)} alt="" loading="lazy" draggable={false} className={styles.placeholder} />
                    </li>
                  ))}
              </ul>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-10 flex justify-center">
        <Link href="/streamer-demo" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong px-3.5 text-sm font-medium text-fg transition-colors hover:bg-surface-2">
          Ver a página de exemplo
          <ArrowUpRight aria-hidden="true" className="size-3.5" strokeWidth={2.25} />
        </Link>
      </div>
    </section>
  )
}
