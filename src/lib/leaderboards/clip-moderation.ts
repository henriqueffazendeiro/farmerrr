'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { isAdminUser } from '@/lib/admin/access'
import { getOwnedLeaderboard } from '@/lib/db/queries'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/supabase/server'
import { recomputeHistory } from '@/lib/sync/history'

// Eliminar clips da competição, para sempre, a partir da página pública: o dono da competição e o administrador do site.
// Cada ação confirma a permissão: uma server action pode ser chamada sem passar pela página.

type Result = { ok: true } | { ok: false; error: string }

/** O utilizador, se puder gerir os clips desta competição. */
async function moderatorOf(leaderboardId: string) {
  const user = await getCurrentUser()
  if (!user || !leaderboardId) return null
  return isAdminUser(user) || await getOwnedLeaderboard(leaderboardId) ? user : null
}

/**
 * Elimina um clip desta competição, sem volta atrás. O registo do vídeo fica na base de dados de propósito:
 * se fosse apagado, a sincronização seguinte com o TikTok voltava a criá-lo e ele voltava a contar.
 */
export async function removeClipAction(leaderboardId: string, videoId: string): Promise<Result> {
  const user = await moderatorOf(String(leaderboardId))
  if (!user) return { ok: false, error: 'Só o dono da competição pode gerir os clips.' }
  const failed: Result = { ok: false, error: 'Não foi possível eliminar o clip. Tenta novamente.' }
  const db = createAdminClient()

  // O clip tem de ser de um clipper desta competição.
  const { data: video } = await db.from('videos').select('social_account_id').eq('id', String(videoId)).maybeSingle()
  const { data: account } = video ? await db.from('social_accounts').select('clipper_profile_id').eq('id', video.social_account_id).maybeSingle() : { data: null }
  const { data: participant } = account ? await db.from('leaderboard_participants').select('id')
    .eq('leaderboard_id', leaderboardId).eq('clipper_profile_id', account.clipper_profile_id).maybeSingle() : { data: null }
  if (!account || !participant) return failed

  // Sem motivo: a verificação automática só repõe os que ela própria retirou (ver reviewAutoExclusions).
  const { error } = await db.from('video_exclusions').upsert({ leaderboard_id: leaderboardId, video_id: videoId, excluded_by: user.id, reason: null }, { onConflict: 'leaderboard_id,video_id' })
  if (error) { console.error('[clip moderation]', error.message); return failed }

  // A escolha já está guardada: se o recálculo falhar, a próxima sincronização acerta os totais.
  try {
    const { error: recomputeError } = await db.rpc('recompute_leaderboard', { p_leaderboard_id: leaderboardId })
    if (recomputeError) throw recomputeError
    await recomputeHistory(db, [account.clipper_profile_id])
  } catch (cause) { console.error('[clip moderation] recálculo', cause) }

  const { data: board } = await db.from('leaderboards').select('slug').eq('id', leaderboardId).maybeSingle()
  if (board) { revalidateTag(`lb:${board.slug}`); revalidatePath(`/${board.slug}`) }
  return { ok: true }
}
