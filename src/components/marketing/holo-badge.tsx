'use client'

import type { PointerEvent, ReactNode } from 'react'
import styles from './hero.module.css'

/** Etiqueta prateada com película holográfica que se inclina com o rato. */
export function HoloBadge({ children }: { children: ReactNode }) {
  function onMove(event: PointerEvent<HTMLSpanElement>) {
    if (event.pointerType !== 'mouse') return
    const el = event.currentTarget
    const rect = el.getBoundingClientRect()
    const dx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) - 0.5
    const dy = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) - 0.5
    el.style.setProperty('--rx', `${(-dy * 18).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${(dx * 14).toFixed(2)}deg`)
    el.style.setProperty('--foil', `${(Math.hypot(dx, dy) * 159.2).toFixed(1)}deg`)
    el.dataset.live = ''
  }

  function onLeave(event: PointerEvent<HTMLSpanElement>) {
    const el = event.currentTarget
    el.removeAttribute('style')
    delete el.dataset.live
  }

  return (
    <span className={styles.holo} onPointerMove={onMove} onPointerLeave={onLeave}>
      {children}
      <span className={styles.foil} aria-hidden="true">
        <span />
      </span>
    </span>
  )
}
