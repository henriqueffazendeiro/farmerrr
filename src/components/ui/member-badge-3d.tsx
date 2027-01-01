import type { CSSProperties } from 'react'
import styles from './member-badge-3d.module.css'

// O mesmo desenho do selo de membro (BadgeCheck do lucide).
const SEAL = 'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z'
const CHECK = 'm8.4 12.2 2.4 2.4 4.8-4.8'
/** Fatias empilhadas que dão a espessura ao selo. */
const LAYERS = 20

/** Selo de membro em 3D, virado de lado e a balançar devagar. Só decorativo. */
export function MemberBadge3D() {
  return <div className={styles.scene} aria-hidden="true">
    <div className={styles.badge}>
      {Array.from({ length: LAYERS }, (_, index) => (
        <svg key={index} viewBox="0 0 24 24" className={styles.side} style={{ '--z': index } as CSSProperties}><path d={SEAL} /></svg>
      ))}
      <svg viewBox="0 0 24 24" className={styles.front} style={{ '--z': LAYERS } as CSSProperties}>
        <defs>
          <linearGradient id="member-badge-face" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffd488" /><stop offset=".45" stopColor="#f49400" /><stop offset="1" stopColor="#d67a00" />
          </linearGradient>
          <linearGradient id="member-badge-rim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3dc" /><stop offset=".5" stopColor="#ffb848" /><stop offset="1" stopColor="#b86500" />
          </linearGradient>
        </defs>
        <path d={SEAL} fill="url(#member-badge-face)" stroke="url(#member-badge-rim)" strokeWidth=".35" />
        <path d={CHECK} className={styles.check} />
      </svg>
    </div>
  </div>
}
