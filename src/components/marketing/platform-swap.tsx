'use client'

import { useEffect, useState } from 'react'
import styles from './ecosystem.module.css'

function TwitchLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#9146FF" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  )
}

function YouTubeLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#FF0033" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z" />
      <path fill="#fff" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  )
}

function KickLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#53FC18" d="M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z" />
    </svg>
  )
}

const PLATFORMS = [
  { name: 'Twitch', logo: <TwitchLogo /> },
  { name: 'YouTube', logo: <YouTubeLogo /> },
  { name: 'Kick', logo: <KickLogo /> },
]

/** Logótipo da plataforma (Twitch, YouTube, Kick), a trocar de 2 em 2 segundos com o "poof" do slideshow.sh. */
export function PlatformSwap() {
  const [{ index, previous }, setState] = useState<{ index: number; previous: number | null }>({ index: 0, previous: null })

  useEffect(() => {
    const timer = setInterval(() => setState(({ index: i }) => ({ index: (i + 1) % PLATFORMS.length, previous: i })), 2000)
    return () => clearInterval(timer)
  }, [])

  return (
    <>
      <span className={styles.logo} role="img" aria-label="Twitch, YouTube ou Kick">
        {PLATFORMS.map((platform, i) => (
          <span
            // A chave muda a cada troca para a animação recomeçar.
            key={`${platform.name}-${i === index ? `in-${index}` : i === previous ? `out-${index}` : 'idle'}`}
            className={i === index ? styles.poofIn : i === previous ? styles.poofOut : styles.hidden}
          >
            {platform.logo}
          </span>
        ))}
        {previous !== null && <span key={`puff-${index}`} className={styles.puff} />}
      </span>
    </>
  )
}
