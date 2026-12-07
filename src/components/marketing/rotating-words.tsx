'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import styles from './hero.module.css'

const HOLD_MS = 2400
const EXIT_MS = 400

/**
 * Troca entre vários textos com a rotação 3D do hero (sai a rodar para cima, entra de baixo).
 * Todas as opções ficam invisíveis na mesma célula da grelha, para a largura ser sempre a da maior.
 */
export function RotatingWords({ items, align = 'center', className }: { items: { id: string; content: ReactNode }[]; align?: 'center' | 'start'; className?: string }) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'enter' | 'exit'>('enter')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setTimeout(
      () => {
        if (phase === 'enter') {
          setPhase('exit')
        } else {
          setIndex((i) => (i + 1) % items.length)
          setPhase('enter')
        }
      },
      phase === 'enter' ? HOLD_MS : EXIT_MS,
    )
    return () => clearTimeout(timer)
  }, [phase, items.length])

  return (
    <span aria-hidden="true" className={cn('inline-grid h-[1lh] align-top', className)}>
      {items.map((item) => (
        <span key={item.id} className="invisible [grid-area:1/1]">
          {item.content}
        </span>
      ))}
      <span className={cn('relative inline-block whitespace-nowrap [grid-area:1/1]', align === 'center' ? 'justify-self-center' : 'justify-self-start')}>
        <span key={`${index}-${phase}`} data-phase={phase} className={styles.word}>
          {items[index].content}
        </span>
      </span>
    </span>
  )
}
