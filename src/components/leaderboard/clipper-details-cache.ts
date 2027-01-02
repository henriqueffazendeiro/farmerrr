import type { ClipperRow, VideoRow } from '@/lib/db/board'

/** earningsCents: prémios ganhos nesta competição (null se o streamer oculta as quantias). discord: se o clipper o associou. */
export type ClipperDetails = { clipper: ClipperRow; videos: VideoRow[]; hasMore?: boolean; earningsCents?: number | null; discord?: string | null }
export type ClipOrder = 'views' | 'recent'
export type ClipsPage = { videos: VideoRow[]; hasMore: boolean }

/** Página seguinte dos clips de um clipper (60 de cada vez), por visualizações ou recentes. */
export async function loadClipperVideos(slug: string, participantId: string, periodKey: string, order: ClipOrder, offset: number, fresh = false): Promise<ClipsPage> {
  const query = new URLSearchParams({ periodo: periodKey, ordem: order, desde: String(offset), ...(fresh ? { gestao: '1' } : {}) })
  const response = await fetch(`/api/leaderboards/${encodeURIComponent(slug)}/clippers/${encodeURIComponent(participantId)}?${query}`)
  if (!response.ok) throw new Error('Clipper indisponível')
  return await response.json() as ClipsPage
}
type Entry = { at: number; promise: Promise<ClipperDetails>; value?: ClipperDetails }

const MAX_AGE = 300_000
const entries = new Map<string, Entry>()
const keyOf = (slug: string, participantId: string, periodKey: string) => `${slug}|${participantId}|${periodKey}`

/** Pede (ou reutiliza) os detalhes de um clipper. Chamado ao passar o rato, para o clique ser instantâneo. */
export function loadClipperDetails(slug: string, participantId: string, periodKey: string, /** Quem gere os clips: sem passar pela cache da Vercel. */ fresh = false): Promise<ClipperDetails> {
  const key = keyOf(slug, participantId, periodKey)
  const cached = entries.get(key)
  if (cached && Date.now() - cached.at < MAX_AGE) return cached.promise
  const entry: Entry = { at: Date.now(), promise: Promise.resolve() as never }
  entry.promise = fetch(`/api/leaderboards/${encodeURIComponent(slug)}/clippers/${encodeURIComponent(participantId)}?periodo=${encodeURIComponent(periodKey)}${fresh ? '&gestao=1' : ''}`)
    .then(async response => {
      if (!response.ok) throw new Error('Clipper indisponível')
      const value = await response.json() as ClipperDetails
      entry.value = value
      return value
    })
    .catch(error => { if (entries.get(key) === entry) entries.delete(key); throw error })
  entries.set(key, entry)
  return entry.promise
}

/** Esquece os detalhes guardados (um clip foi eliminado). */
export const forgetClipperDetails = () => entries.clear()

/** Detalhes já carregados (para mostrar logo no primeiro render do diálogo). */
export function cachedClipperDetails(slug: string, participantId: string, periodKey: string) {
  const entry = entries.get(keyOf(slug, participantId, periodKey))
  return entry && Date.now() - entry.at < MAX_AGE ? entry.value ?? null : null
}
