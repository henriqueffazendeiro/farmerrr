import type { ReactNode } from 'react'
import { RotatingWords } from './rotating-words'
import styles from './hero.module.css'

const ICON = 'size-[0.84em] shrink-0'
const TIKTOK_PATH = 'M16.7 1h-3.5v14.8a3.1 3.1 0 1 1-2.7-3.1V9.1a6.7 6.7 0 1 0 6.2 6.7V8.3a9.1 9.1 0 0 0 5.3 1.7V6.5A5.5 5.5 0 0 1 16.7 1Z'

/** Nota do TikTok com o desfasamento ciano/rosa da marca. */
function TikTokMark() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true">
      <path d={TIKTOK_PATH} fill="#25F4EE" transform="translate(-0.9 -0.9)" />
      <path d={TIKTOK_PATH} fill="#FE2C55" transform="translate(0.9 0.9)" />
      <path d={TIKTOK_PATH} fill="#fff" />
    </svg>
  )
}

/** Marca do MB WAY: "MB" branco entre os dois parênteses vermelhos (versão para fundo escuro). */
function MbWayMark() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6.6V4.6Q3 3 4.6 3h14.8Q21 3 21 4.6v2M3 17.4v2Q3 21 4.6 21h14.8q1.6 0 1.6-1.6v-2" stroke="#E3001B" strokeWidth="1.9" />
      <path d="M3.4 16 5 8l3 5.6L11 8l1.6 8M14.6 8v8h3.1a2.1 2.1 0 0 0 0-4.2h-3.1M14.6 8h2.7a1.9 1.9 0 0 1 0 3.8" stroke="#fff" strokeWidth="1.7" />
    </svg>
  )
}

function TwitchMark() {
  return (
    <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true">
      <path fill="#9146FF" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  )
}

const WORDS: { label: string; icon: ReactNode }[] = [
  { label: 'Repercute.', icon: <TikTokMark /> },
  { label: 'Recebe.', icon: <MbWayMark /> },
  { label: 'Reage.', icon: <TwitchMark /> },
]

function Word({ word }: { word: (typeof WORDS)[number] }) {
  return (
    <span className="flex h-[1lh] items-center gap-[0.24em] whitespace-nowrap">
      {word.icon}
      {word.label}
    </span>
  )
}

const ITEMS = WORDS.map((word) => ({ id: word.label, content: <Word word={word} /> }))

/** "Repercute. / Recebe. / Reage." a rodar em 3D, com "Tudo bem fazer clipfarm." por baixo. */
export function HeroHeadline() {
  return (
    <h1 className="inline">
      <span className="sr-only">Repercute. Recebe. Reage. Tudo bem fazer clipfarm.</span>
      <RotatingWords items={ITEMS} />
      <br />
      <span aria-hidden="true" className={styles.two}>
        Tudo bem fazer clipfarm.
      </span>
    </h1>
  )
}
