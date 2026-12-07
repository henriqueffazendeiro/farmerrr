'use client'

import type { PointerEvent, ReactNode, TouchEvent } from 'react'
import styles from './hero.module.css'

/** Etiqueta prateada com película holográfica que se inclina com o rato (ou com o dedo, no telemóvel). */
export function HoloBadge({ children }: { children: ReactNode }) {
  function tiltTo(el: HTMLElement, x: number, y: number) {
    const rect = el.getBoundingClientRect()
    const dx = Math.min(1, Math.max(0, (x - rect.left) / rect.width)) - 0.5
    const dy = Math.min(1, Math.max(0, (y - rect.top) / rect.height)) - 0.5
    el.style.setProperty('--rx', `${(-dy * 18).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${(dx * 14).toFixed(2)}deg`)
    el.style.setProperty('--foil', `${(Math.hypot(dx, dy) * 159.2).toFixed(1)}deg`)
    el.dataset.live = ''
  }

  function reset(el: HTMLElement) {
    el.removeAttribute('style')
    delete el.dataset.live
  }

  function onMove(event: PointerEvent<HTMLSpanElement>) {
    if (event.pointerType === 'mouse') tiltTo(event.currentTarget, event.clientX, event.clientY)
  }

  // No telemóvel segue o dedo enquanto ele passa por cima; ao largar volta ao normal.
  function onTouch(event: TouchEvent<HTMLSpanElement>) {
    const touch = event.touches[0]
    if (touch) tiltTo(event.currentTarget, touch.clientX, touch.clientY)
  }

  return (
    <span
      className={styles.holo}
      onPointerMove={onMove}
      onPointerLeave={(event) => event.pointerType === 'mouse' && reset(event.currentTarget)}
      onTouchStart={onTouch}
      onTouchMove={onTouch}
      onTouchEnd={(event) => reset(event.currentTarget)}
      onTouchCancel={(event) => reset(event.currentTarget)}
    >
      {children}
      <span className={styles.foil} aria-hidden="true">
        <span />
      </span>
    </span>
  )
}
