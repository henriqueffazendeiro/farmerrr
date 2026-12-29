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

type Board = { id: string; names: string[] }

async function boardsFor(admin: Admin, accountId: string): Promise<Board[]> {
  const { data: account, error } = await admin.from('social_accounts')
    .select('clipper_profile_id').eq('id', accountId).maybeSingle()
  if (error) throw error
  if (!account) return []

  const { data: participants, error: participantError } = await admin.from('leaderboard_participants')
    .select('leaderboard_id').eq('clipper_profile_id', account.clipper_profile_id).eq('status', 'active')
  if (participantError) throw participantError
  const ids = [...new Set((participants ?? []).map(p => p.leaderboard_id))]
  if (ids.length === 0) return []

  const { data: boards, error: boardError } = await admin.from('leaderboards')
    .select('id,name,slug,creator_id').in('id', ids)
  if (boardError) throw boardError
  const creatorIds = [...new Set((boards ?? []).map(b => b.creator_id))]
  const [{ data: creators, error: creatorError }, { data: channels, error: channelError }] = await Promise.all([
    admin.from('creators').select('id,name').in('id', creatorIds),
    admin.from('stream_connections').select('creator_id,channel_name').in('creator_id', creatorIds),
  ])
  if (creatorError) throw creatorError
  if (channelError) throw channelError

  return (boards ?? []).map(board => ({
    id: board.id,
    names: streamerNames([
      board.name, board.slug,
      creators?.find(c => c.id === board.creator_id)?.name,
      ...(channels ?? []).filter(c => c.creator_id === board.creator_id).map(c => c.channel_name),
    ]),
  }))
}

/** Clips acabados de chegar: os que não referem o streamer na legenda não contam. */
export async function verifyNewVideos(admin: Admin, accountId: string, videoIds: string[]): Promise<void> {
  if (videoIds.length === 0) return
  const boards = await boardsFor(admin, accountId)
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
export async function reviewAutoExclusions(admin: Admin, accountId: string): Promise<void> {
  const boards = await boardsFor(admin, accountId)
  if (boards.length === 0) return

  const { data: exclusions, error } = await admin.from('video_exclusions')
    .select('id,leaderboard_id,video_id')
    .in('leaderboard_id', boards.map(b => b.id)).eq('reason', REASON_REJECTED)
    .order('created_at').limit(1000)
  if (error) throw error
  if (!exclusions?.length) return

  const { data: videos, error: videoError } = await admin.from('videos')
    .select('id,caption').eq('social_account_id', accountId)
    .in('id', [...new Set(exclusions.map(x => x.video_id))])
  if (videoError) throw videoError
  const captions = new Map((videos ?? []).map(v => [v.id, v.caption]))

  const lift = exclusions.filter(exclusion => {
    const board = boards.find(b => b.id === exclusion.leaderboard_id)
    return board && captions.has(exclusion.video_id) && mentionsStreamer(captions.get(exclusion.video_id), board.names)
  }).map(exclusion => exclusion.id)
  if (lift.length === 0) return

  const { error: liftError } = await admin.from('video_exclusions').delete().in('id', lift)
  if (liftError) throw liftError
}
