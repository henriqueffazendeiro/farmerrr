import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/db/types'
import { mentionsStreamer, streamerNames } from '@/lib/verification/match'

type Admin = SupabaseClient<Database>

/**
 * Verificação automática dos clips novos (a partir de 29/12/2026; os que já
 * existiam ficam como estavam).
 *
 * Um clip conta numa página se a legenda referir o streamer (#wb3nji,
 * @B3NJI, "Benji"…). Os que não referem ficam em `video_exclusions` com este
 * motivo, por isso o streamer vê-os no painel e pode voltar a incluí-los.
 */
export const REASON_REJECTED = 'Verificação automática: a legenda não refere o streamer'

type Account = { id: string; clipper_profile_id: string }
type Board = { id: string; names: string[] }

type BoardRow = { leaderboards: { id: string; name: string; slug: string
  creators: { name: string; stream_connections: { channel_name: string }[] } | null } | null }

async function boardsFor(admin: Admin, account: Account): Promise<Board[]> {
  const { data, error } = await admin.from('leaderboard_participants')
    .select('leaderboards(id,name,slug,creators(name,stream_connections(channel_name)))' as '*')
    .eq('clipper_profile_id', account.clipper_profile_id).eq('status', 'active')
  if (error) throw error

  return ((data ?? []) as unknown as BoardRow[]).flatMap(({ leaderboards: board }) => board ? [{
    id: board.id,
    names: streamerNames([
      board.name, board.slug, board.creators?.name,
      ...(board.creators?.stream_connections ?? []).map(c => c.channel_name),
    ]),
  }] : [])
}

/** Clips acabados de chegar: os que não referem o streamer na legenda não contam. */
export async function verifyNewVideos(admin: Admin, account: Account, videoIds: string[]): Promise<void> {
  if (videoIds.length === 0) return
  const boards = await boardsFor(admin, account)
  if (boards.length === 0) return

  const { data: videos, error } = await admin.from('videos').select('id,caption').in('id', videoIds)
  if (error) throw error

  const rows = boards.flatMap(board => (videos ?? [])
    .filter(video => !mentionsStreamer(video.caption, board.names))
    .map(video => ({ leaderboard_id: board.id, video_id: video.id, excluded_by: null, reason: REASON_REJECTED })))
  if (rows.length === 0) return

  const { error: insertError } = await admin.from('video_exclusions')
    .upsert(rows, { onConflict: 'leaderboard_id,video_id', ignoreDuplicates: true })
  if (insertError) throw insertError
}

/**
 * Devolve à contagem os clips cuja legenda passou a referir o streamer
 * (o clipper editou-a depois de publicar). Nunca mexe nas exclusões feitas
 * à mão nem exclui clips que o streamer tenha voltado a incluir.
 */
export async function reviewAutoExclusions(admin: Admin, account: Account): Promise<void> {
  const { data, error } = await admin.from('video_exclusions')
    .select('id,leaderboard_id,videos!inner(caption)' as '*')
    .eq('reason', REASON_REJECTED).eq('videos.social_account_id' as 'video_id', account.id)
    .order('created_at').limit(1000)
  if (error) throw error
  const exclusions = (data ?? []) as unknown as { id: string; leaderboard_id: string; videos: { caption: string | null } }[]
  if (exclusions.length === 0) return

  const boards = await boardsFor(admin, account)
  const lift = exclusions.filter(exclusion => {
    const board = boards.find(b => b.id === exclusion.leaderboard_id)
    return board && mentionsStreamer(exclusion.videos.caption, board.names)
  }).map(exclusion => exclusion.id)
  if (lift.length === 0) return

  const { error: liftError } = await admin.from('video_exclusions').delete().in('id', lift)
  if (liftError) throw liftError
}
