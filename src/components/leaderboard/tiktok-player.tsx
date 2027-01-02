'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronUp, ChevronDown, Trash2, X } from 'lucide-react'
import styles from './tiktok-player.module.css'

type PlayerVideo = { provider_video_id?: string; url: string | null; caption: string | null; /** Capa, à vista enquanto o vídeo carrega. */ poster?: string | null }

/** O clip a mostrar depois de eliminar o que está aberto: o seguinte da lista ou, se era o último, o anterior. */
export function clipAfter<T extends { id: string }>(clips: T[], id: string, removed: ReadonlySet<string>): T | null {
  const index = clips.findIndex(clip => clip.id === id)
  if (index < 0) return null
  const left = (clip: T) => !removed.has(clip.id)
  return clips.slice(index + 1).find(left) ?? clips.slice(0, index).reverse().find(left) ?? null
}

/**
 * Leitor do TikTok. Normalmente é um pop-up por cima de tudo. Com `docked` (dentro de uma aba lateral, em ecrãs largos)
 * fica encostado à esquerda da aba, ao mesmo nível: dá para continuar a mexer na aba com o vídeo aberto.
 */
export function TikTokPlayer({ video, onClose, onPrevious, onNext, onRemove, docked: dock = false }: { video: PlayerVideo; onClose: () => void; onPrevious?: () => void; onNext?: () => void; /** Só para quem gere a competição: eliminar este clip da competição. */ onRemove?: () => void; docked?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Ao lado da aba só quando há espaço; no telemóvel a aba ocupa o ecrã todo e o vídeo abre por cima, como sempre.
  const [docked] = useState(() => dock && window.matchMedia('(min-width: 1024px)').matches)
  const videoId = video.provider_video_id && /^\d+$/.test(video.provider_video_id) ? video.provider_video_id : video.url?.match(/\/(?:video|embed\/v2|player\/v1)\/(\d+)/)?.[1]
  // Vídeos inventados da página de demonstração: não há TikTok para mostrar.
  const isDemo = /^(demo|ficticio)-/.test(video.provider_video_id ?? '')
  const externalUrl = isDemo ? null : video.url ?? (videoId ? `https://www.tiktok.com/@_/video/${videoId}` : null)
  const dockedPanel = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)

  // O leitor do TikTok arranca sem som. Abre-se sempre com um clique, por isso pedimos-lhe o som quando fica
  // pronto e quando começa a tocar, uma vez por vídeo; se depois a pessoa o silenciar, fica silenciado.
  useEffect(() => {
    if (!videoId) return
    let unmutedWhilePlaying = false
    const unMute = () => frame.current?.contentWindow?.postMessage({ type: 'unMute', 'x-tiktok-player': true }, 'https://www.tiktok.com')
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.tiktok.com' || event.source !== frame.current?.contentWindow) return
      let data: unknown = event.data
      if (typeof data === 'string') try { data = JSON.parse(data) } catch { return }
      if (!data || typeof data !== 'object') return
      const { type, value } = data as { type?: unknown; value?: unknown }
      if (type === 'onPlayerReady') unMute()
      else if (type === 'onStateChange' && value === 1 && !unmutedWhilePlaying) { unmutedWhilePlaying = true; unMute() }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [videoId])

  useLayoutEffect(() => {
    if (docked) return
    const element = dialog.current
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      document.documentElement.style.overflow = previousOverflow
    }
  }, [docked])

  // Ao lado da aba, o Esc fecha primeiro o vídeo (e não a aba).
  useEffect(() => {
    if (!docked) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Com um pop-up aberto por cima (eliminar clip), o Esc é dele.
      if (event.target instanceof Element && event.target.closest('dialog') && event.target.closest('dialog') !== dockedPanel.current?.closest('dialog')) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [docked, onClose])

  const content = <div className={styles.content} data-removable={onRemove ? true : undefined}>
    {onRemove && <button type="button" className={`${styles.control} ${styles.remove} press`} onClick={onRemove} aria-label="Eliminar clip" title="Eliminar clip" aria-haspopup="dialog"><Trash2 size={18} /></button>}
    <div className={styles.videoFrame} data-player-frame data-poster={video.poster ? true : undefined} style={video.poster ? { backgroundImage: `url(${JSON.stringify(video.poster)})` } : undefined}>
    {isDemo ? <div className={styles.demo}><strong>Isto é um demo</strong><span>Numa página real, o TikTok do clipper aparece aqui.</span></div>
      : videoId ? <iframe ref={frame} key={videoId} className={styles.player}
      src={`https://www.tiktok.com/player/v1/${videoId}?autoplay=1&rel=0`}
      title={video.caption ?? 'Vídeo do TikTok'} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen />
      : <p className={styles.unavailable}>Não foi possível carregar este vídeo.</p>}
    </div>
    <div className={styles.controls}>
      <button type="button" className={`${styles.control} press`} onClick={onClose} aria-label="Fechar vídeo" title="Fechar vídeo" autoFocus={!docked}><X size={20} /></button>
      <div className={styles.navigation}>
        <button type="button" className={`${styles.control} press`} onClick={onPrevious} disabled={!onPrevious} aria-label="Vídeo anterior" title="Vídeo anterior"><ChevronUp size={24} /></button>
        <button type="button" className={`${styles.control} press`} onClick={onNext} disabled={!onNext} aria-label="Vídeo seguinte" title="Vídeo seguinte"><ChevronDown size={24} /></button>
      </div>
      {externalUrl ? <a className={`${styles.control} press`} href={externalUrl} target="_blank" rel="noopener noreferrer" aria-label="Abrir no TikTok" title="Abrir no TikTok">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M16.7 1h-3.5v14.8a3.1 3.1 0 1 1-2.7-3.1V9.1a6.7 6.7 0 1 0 6.2 6.7V8.3a9.1 9.1 0 0 0 5.3 1.7V6.5A5.5 5.5 0 0 1 16.7 1Z" /></svg>
      </a> : <span />}
    </div>
  </div>

  if (docked) return <div ref={dockedPanel} className={styles.docked} data-docked-player data-removable={onRemove ? true : undefined} role="region" aria-label="Vídeo do TikTok" onClick={event => event.stopPropagation()}>{content}</div>

  return <dialog ref={dialog} className={styles.dialog} aria-label="Vídeo do TikTok"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose() }}
    onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) onClose() }}>
    {content}
  </dialog>
}
