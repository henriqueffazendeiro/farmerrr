'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { prepareHowMediaUpload, removeHowMedia, saveHowMedia } from '@/lib/leaderboards/how-media'
import styles from './how-it-works-media.module.css'

type Media = { url: string; kind: 'image' | 'video' } | null
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,.mov'
const BY_EXTENSION: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }

/**
 * Imagem ou vídeo no topo do "Como funciona".
 * Visitantes: só vêem o que o streamer pôs (ou nada). Dono: um quadrado tracejado com "+" para carregar, e depois trocar/remover.
 * Na demonstração (sandbox) o ficheiro fica só neste ecrã.
 */
export function HowItWorksMedia({ leaderboardId, initial, editable, sandbox = false, onChange }: {
  leaderboardId: string
  initial: Media
  editable: boolean
  sandbox?: boolean
  onChange?: (media: Media) => void
}) {
  const [media, setMediaState] = useState<Media>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()

  function setMedia(next: Media) { setMediaState(next); onChange?.(next) }

  async function upload(file: File) {
    setError(null)
    const type = file.type || BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] || ''
    const kind = type.startsWith('video/') ? 'video' : type.startsWith('image/') ? 'image' : null
    if (!kind) { setError('Usa uma imagem (JPG, PNG, WebP, GIF) ou um vídeo (MP4, MOV, WebM).'); return }
    if (file.size > 50 * 1024 * 1024) { setError('O ficheiro deve ter até 50 MB.'); return }
    if (sandbox) { setMedia({ url: URL.createObjectURL(file), kind }); return }
    setBusy(true)
    try {
      const prepared = await prepareHowMediaUpload(leaderboardId, type, file.size)
      if (!prepared.ok) { setError(prepared.error); return }
      const { error: uploadError } = await createClient().storage.from('page-media').uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: type })
      if (uploadError) { setError('O envio falhou. Tenta novamente.'); return }
      const saved = await saveHowMedia(leaderboardId, prepared.path)
      if (!saved.ok) { setError(saved.error); return }
      setMedia({ url: saved.url, kind: saved.kind })
      router.refresh()
    } catch {
      setError('O envio falhou. Tenta novamente.')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setError(null)
    if (sandbox) { setMedia(null); return }
    setBusy(true)
    try {
      const result = await removeHowMedia(leaderboardId)
      if (!result.ok) { setError(result.error); return }
      setMedia(null)
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  if (!media && !editable) return null

  const picker = <input ref={input} type="file" accept={ACCEPT} hidden onChange={event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void upload(file)
  }} />

  return <div className={styles.wrap}>
    {editable && <div className={`${styles.label} ${media ? styles.labelOn : ''}`}>
      <span id={`${leaderboardId}-popup`}>Pop-up obrigatório</span>
      {/* Ligado = há imagem/vídeo. Desligar remove-o; ligar abre a escolha do ficheiro. */}
      <button type="button" role="switch" aria-checked={!!media} aria-labelledby={`${leaderboardId}-popup`} className={styles.switch} disabled={busy}
        title={media ? 'Desligar (remove a imagem ou vídeo)' : 'Ligar (escolhe uma imagem ou vídeo)'}
        onClick={() => media ? void remove() : input.current?.click()} />
    </div>}
    {media ? editable
      // Dono: clicar em cima troca o ficheiro. O vídeo fica a correr sem som, só para pré-visualizar.
      ? <button type="button" className={`${styles.frame} ${styles.frameEditable}`} disabled={busy} onClick={() => input.current?.click()} aria-label="Trocar imagem ou vídeo"
          onDragOver={event => event.preventDefault()}
          onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files?.[0]; if (file) void upload(file) }}>
          {media.kind === 'video'
            ? <video key={media.url} src={media.url} autoPlay muted loop playsInline className={styles.media} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={media.url} alt="" className={styles.media} />}
          <span className={styles.overlay}>{busy ? <Loader2 size={22} className={styles.spin} /> : <strong>Clica para trocar</strong>}</span>
        </button>
      // Clipper/visitante: o mesmo título e, ao clicar, descarrega o ficheiro (?download= faz o Storage enviá-lo como anexo).
      : <>
          <div className={`${styles.label} ${styles.labelOn}`}><span>Pop-up obrigatório</span></div>
          <a className={`${styles.frame} ${styles.frameEditable}`} href={`${media.url}?download=${`como-funciona.${media.url.split('.').pop()}`}`} download aria-label="Descarregar imagem ou vídeo">
            {media.kind === 'video'
              ? <video key={media.url} src={media.url} autoPlay muted loop playsInline className={styles.media} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={media.url} alt="Como funciona" className={styles.media} />}
            <span className={styles.overlay}><strong>Clica para descarregar</strong></span>
          </a>
        </>
    : <button type="button" className={styles.drop} disabled={busy} onClick={() => input.current?.click()}
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); const file = event.dataTransfer.files?.[0]; if (file) void upload(file) }}>
      {busy ? <Loader2 size={26} className={styles.spin} /> : <Plus size={28} strokeWidth={1.5} />}
      <strong>{busy ? 'A carregar…' : 'Adicionar imagem ou vídeo'}</strong>
      <span>JPG, PNG, GIF, MP4 ou MOV · até 50 MB</span>
    </button>}
    {editable && picker}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </div>
}
