'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { LoaderCircle, X } from 'lucide-react'
import { CelebrationConfetti } from './celebration-confetti'
import { liveTagFor } from '@/components/lives/live-clips'
import styles from './page-ready.module.css'

type Props = {
  title?: string
  description?: string
  action?: string
  /** Parâmetros do endereço que abriram o pop-up (saem ao abrir, para não voltar a aparecer ao atualizar). */
  param?: string | string[]
  /** Imagem do topo (por defeito o gato). */
  image?: string
  /** Em vez da imagem do topo (ex.: o selo de membro em 3D). */
  icon?: ReactNode
  /** Animação: papelinhos (por defeito), notas, ou nenhuma (avisos sem nada a celebrar). */
  celebration?: 'confetti' | 'money' | 'none'
  /** O botão principal envia este formulário (ex.: "Levantar"), em vez de só fechar o pop-up. */
  submit?: { action: (form: FormData) => void | Promise<void>; fields: Record<string, string>; pendingLabel?: string }
  /** Depois de fechado, não volta a aparecer neste browser enquanto a chave for a mesma. */
  dismissKey?: string
  /** Pop-up de espera: sem botão principal (só o X fecha, o Esc não); mostra este texto com um círculo a rodar. */
  waiting?: string
  /** Clipper acabado de entrar: em vez da descrição, lembra as hashtags da competição (#slug) e da live de hoje (#29/12). */
  hashtags?: { slug: string }
}

/** O # do dia de hoje (#29/12), calculado no browser para ser a data local de quem lê. */
function useTodayTag() {
  const [tag, setTag] = useState('')
  useEffect(() => {
    const now = new Date()
    setTag(liveTagFor(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`))
  }, [])
  return tag
}

function Hashtags({ slug }: { slug: string }) {
  const today = useTodayTag()
  return <p id="page-ready-description" className={styles.tags}>Usa <strong>#{slug}</strong> na descrição para o clip ser elegível e <strong>{today || '#dia/mês'}</strong> para o associar à live de hoje.</p>
}

function SubmitAction({ label, pendingLabel }: { label: string; pendingLabel?: string }) {
  const { pending } = useFormStatus()
  return <button type="submit" className={`${styles.enter} press`} disabled={pending} autoFocus>{pending ? pendingLabel ?? label : label}</button>
}

/** Pop-up de celebração: "Página pronta" para o streamer; também usado quando um clipper entra na competição. */
export function PageReady({ title = 'Página pronta', description = 'Está tudo preparado para receber a comunidade.', action = 'Ver página', param = 'criada', image = '/popcat.webp', icon, celebration = 'confetti', submit, dismissKey, waiting, hashtags }: Props = {}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [closed, setClosed] = useState(false)
  const [notice, setNotice] = useState('')
  const params = [param].flat().join(',')

  const close = () => {
    if (dismissKey) try { localStorage.setItem(dismissKey, '1') } catch { /* Storage may be disabled. */ }
    setClosed(true)
  }

  useLayoutEffect(() => {
    if (closed) return
    if (dismissKey) {
      let dismissed = false
      try { dismissed = localStorage.getItem(dismissKey) === '1' } catch { /* Storage may be disabled. */ }
      if (dismissed) { setClosed(true); return }
    }
    const element = dialog.current
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    element?.showModal()
    try {
      setNotice(sessionStorage.getItem('onboarding-notice') ?? '')
      sessionStorage.removeItem('onboarding-notice')
    } catch { /* Storage may be disabled. */ }
    const url = new URL(window.location.href)
    const names = params.split(',')
    if (names.some(name => url.searchParams.has(name))) {
      names.forEach(name => url.searchParams.delete(name))
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
    return () => { element?.close(); document.documentElement.style.overflow = previous }
  }, [closed, params, dismissKey])

  if (closed) return null
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="page-ready-title" aria-describedby="page-ready-description"
    onCancel={event => { event.preventDefault(); if (!waiting) close() }}>
    {celebration !== 'none' && <CelebrationConfetti variant={celebration} />}
    <div className={styles.content}>
      <button type="button" className={`${styles.close} press`} aria-label="Fechar" onClick={close}><X size={18} /></button>
      {icon ?? <img className={styles.check} src={image} alt="" width={128} height={128} />}
      <h1 id="page-ready-title">{title}</h1>
      {hashtags ? <Hashtags slug={hashtags.slug} /> : <p id="page-ready-description">{description}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {waiting ? <p role="status" className={styles.waiting}><LoaderCircle size={16} aria-hidden="true" />{waiting}</p> : submit ? <form action={submit.action} onSubmit={() => { if (dismissKey) try { localStorage.setItem(dismissKey, '1') } catch { /* Storage may be disabled. */ } }}>
        {Object.entries(submit.fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <SubmitAction label={action} pendingLabel={submit.pendingLabel} />
      </form> : <button type="button" className={`${styles.enter} press`} onClick={close} autoFocus>{action}</button>}
    </div>
  </dialog>
}
