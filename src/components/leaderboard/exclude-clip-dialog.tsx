'use client'

import { useLayoutEffect, useRef, useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { removeClipAction } from '@/lib/leaderboards/clip-moderation'
import styles from '@/components/dashboard/page-ready.module.css'
import ban from './ban-clipper-dialog.module.css'

export type ClipTarget = { id: string; title: string; author: string; publishedAt: string; /** Capa: é ela que se desfaz em partículas. */ thumbnail: string | null }

/** Pop-up para confirmar que um clip é eliminado da competição, para sempre. */
export function ExcludeClipDialog({ leaderboardId, clip, closedMonth, local = false, onClose, onExcluded }: {
  leaderboardId: string; clip: ClipTarget
  /** O clip é de um mês que já fechou: o ranking e os prémios desse mês não mudam. */ closedMonth: boolean
  /** Demonstração: elimina só no ecrã, sem ir ao servidor. */ local?: boolean
  onClose: () => void; onExcluded: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  // Abre sempre por cima do leitor, que já bloqueia o scroll da página.
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  const close = () => { if (!pending) onClose() }

  /** O pop-up sai (com uma animação curta) e só depois o clip se desintegra. */
  async function leave() {
    const element = dialog.current
    if (element && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const options = { duration: 160, easing: 'ease-in', fill: 'forwards' as const }
      element.animate({ opacity: 0 }, { ...options, pseudoElement: '::backdrop' })
      await element.animate({ opacity: 0, transform: 'scale(.96)' }, options).finished.catch(() => {})
    }
    onExcluded()
  }

  function confirm() {
    setError('')
    if (local) { startTransition(leave); return }
    startTransition(async () => {
      const result = await removeClipAction(leaderboardId, clip.id)
        .catch(() => ({ ok: false as const, error: 'Não foi possível eliminar o clip. Tenta novamente.' }))
      if (result.ok) await leave()
      else setError(result.error)
    })
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="exclude-clip-title" onCancel={event => { event.preventDefault(); close() }}>
    <div className={`${styles.content} ${ban.form}`}>
      <button type="button" className={`${styles.close} press`} aria-label="Fechar" onClick={close}><X size={18} /></button>
      <h1 id="exclude-clip-title" className={ban.title}>Eliminar clip</h1>
      <p className="line-clamp-3"><strong className="font-medium text-fg">{clip.author}</strong>: {clip.title}</p>
      <p>O clip sai da competição para sempre e as views dele deixam de contar. Não dá para voltar atrás.</p>
      {closedMonth && <p>É de um mês que já fechou: o ranking e os prémios desse mês não mudam.</p>}
      {error && <p role="alert" className={ban.error}>{error}</p>}
      <button type="button" className={`press ${styles.enter} ${ban.submit}`} disabled={pending} onClick={confirm} autoFocus>{pending ? 'A eliminar…' : 'Eliminar para sempre'}</button>
    </div>
  </dialog>
}
