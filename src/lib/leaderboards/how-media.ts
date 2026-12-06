'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { getOwnedLeaderboard } from '@/lib/db/queries'
import { createAdminClient } from '@/lib/supabase/admin'

/** Imagem ou vídeo do "Como funciona". O ficheiro vai do browser direto para o Storage (URL assinado), não passa pela Vercel. */
const BUCKET = 'page-media'
const HOW_MEDIA_MAX = 50 * 1024 * 1024
const TYPES: Record<string, { ext: string; kind: 'image' | 'video' }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' }, 'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' }, 'image/gif': { ext: 'gif', kind: 'image' },
  'video/mp4': { ext: 'mp4', kind: 'video' }, 'video/quicktime': { ext: 'mov', kind: 'video' }, 'video/webm': { ext: 'webm', kind: 'video' },
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

function refresh(slug: string) {
  revalidateTag(`lb:${slug}`)
  revalidatePath(`/${slug}`)
}

/** Remove o ficheiro antigo, se for deste bucket e desta competição. */
async function removeStored(leaderboardId: string, url: string | null | undefined) {
  if (!url) return
  const storage = createAdminClient().storage.from(BUCKET)
  const prefix = storage.getPublicUrl(`${leaderboardId}/`).data.publicUrl
  if (url.startsWith(prefix)) await storage.remove([`${leaderboardId}/${url.slice(prefix.length)}`])
}

export async function prepareHowMediaUpload(leaderboardId: string, contentType: string, size: number): Promise<Result<{ path: string; token: string }>> {
  const lb = await getOwnedLeaderboard(leaderboardId)
  if (!lb) return { ok: false, error: 'Só o dono da página pode mudar isto.' }
  if (!Object.prototype.hasOwnProperty.call(lb, 'how_media_url')) return { ok: false, error: 'Esta funcionalidade ainda não está ativa.' }
  const type = TYPES[contentType]
  if (!type) return { ok: false, error: 'Usa uma imagem (JPG, PNG, WebP, GIF) ou um vídeo (MP4, MOV, WebM).' }
  if (!(size > 0) || size > HOW_MEDIA_MAX) return { ok: false, error: 'O ficheiro deve ter até 50 MB.' }
  const path = `${leaderboardId}/${randomUUID()}.${type.ext}`
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path)
  if (error || !data) return { ok: false, error: 'Não foi possível preparar o envio. Tenta novamente.' }
  return { ok: true, path, token: data.token }
}

export async function saveHowMedia(leaderboardId: string, path: string): Promise<Result<{ url: string; kind: 'image' | 'video' }>> {
  const lb = await getOwnedLeaderboard(leaderboardId)
  if (!lb) return { ok: false, error: 'Só o dono da página pode mudar isto.' }
  const match = path.match(/^([0-9a-f-]{36})\/([0-9a-f-]{36})\.(jpg|png|webp|gif|mp4|mov|webm)$/)
  if (!match || match[1] !== leaderboardId) return { ok: false, error: 'Ficheiro inválido.' }
  const admin = createAdminClient()
  const storage = admin.storage.from(BUCKET)
  const { data: found } = await storage.list(leaderboardId, { search: `${match[2]}.${match[3]}` })
  if (!found?.length) return { ok: false, error: 'O envio não terminou. Tenta novamente.' }
  const kind = ['mp4', 'mov', 'webm'].includes(match[3]) ? 'video' : 'image'
  const url = storage.getPublicUrl(path).data.publicUrl
  const { error } = await admin.from('leaderboards').update({ how_media_url: url, how_media_type: kind }).eq('id', leaderboardId)
  if (error) { await storage.remove([path]); return { ok: false, error: 'Não foi possível guardar. Tenta novamente.' } }
  await removeStored(leaderboardId, lb.how_media_url)
  refresh(lb.slug)
  return { ok: true, url, kind }
}

export async function removeHowMedia(leaderboardId: string): Promise<Result<object>> {
  const lb = await getOwnedLeaderboard(leaderboardId)
  if (!lb) return { ok: false, error: 'Só o dono da página pode mudar isto.' }
  const { error } = await createAdminClient().from('leaderboards').update({ how_media_url: null, how_media_type: null }).eq('id', leaderboardId)
  if (error) return { ok: false, error: 'Não foi possível remover. Tenta novamente.' }
  await removeStored(leaderboardId, lb.how_media_url)
  refresh(lb.slug)
  return { ok: true }
}
