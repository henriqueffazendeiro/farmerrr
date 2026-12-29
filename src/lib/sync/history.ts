import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/db/types'
import { HISTORY_PERIOD } from '@/lib/period'

type MetricVideo = {
  id: string; social_account_id: string; latest_views: number; latest_likes: number;
  latest_comments: number; latest_shares: number
}

export function historyMetrics(videos: MetricVideo[], excluded: Set<string>) {
  const valid = videos.filter(v => !excluded.has(v.id))
  const total_views = valid.reduce((n, v) => n + v.latest_views, 0)
  const best = [...valid].sort((a, b) => b.latest_views - a.latest_views || a.id.localeCompare(b.id))[0]
  return { total_views, total_likes: valid.reduce((n, v) => n + v.latest_likes, 0),
    total_comments: valid.reduce((n, v) => n + v.latest_comments, 0),
    total_shares: valid.reduce((n, v) => n + v.latest_shares, 0),
    video_count: valid.length, avg_views: valid.length ? Math.floor(total_views / valid.length) : 0,
    best_video_id: best?.id ?? null }
}

/** Histórico ("desde sempre") só dos clippers indicados; nunca relê as contas todas. */
export async function recomputeHistory(admin: SupabaseClient<Database>, clipperProfileIds: string[]) {
  if (clipperProfileIds.length === 0) return
  const [{ data: participants, error: participantError }, { data: accounts, error: accountsError }] = await Promise.all([
    admin.from('leaderboard_participants').select('id,leaderboard_id,clipper_profile_id')
      .in('clipper_profile_id', clipperProfileIds).eq('status', 'active').order('id'),
    admin.from('social_accounts').select('id,provider,clipper_profile_id').in('clipper_profile_id', clipperProfileIds),
  ])
  if (participantError) throw participantError
  if (accountsError) throw accountsError
  if (!participants?.length || !accounts?.length) return
  const accountIds = accounts.map(a => a.id)
  const boardIds = [...new Set(participants.map(p => p.leaderboard_id))]
  const { data: boards, error: boardError } = await admin.from('leaderboards').select('id,platforms').in('id', boardIds)
  if (boardError) throw boardError

  const videos = new Map<string, MetricVideo[]>()
  const now = new Date().toISOString()
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.from('videos')
      .select('id,social_account_id,latest_views,latest_likes,latest_comments,latest_shares')
      .in('social_account_id', accountIds).eq('is_deleted', false)
      .lt('published_at', now).order('id').range(offset, offset + 999)
    if (error) throw error
    for (const video of data ?? []) {
      const list = videos.get(video.social_account_id)
      if (list) list.push(video)
      else videos.set(video.social_account_id, [video])
    }
    if (!data || data.length < 1000) break
  }

  const excluded = new Map(boardIds.map(id => [id, new Set<string>()]))
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.from('video_exclusions')
      .select('leaderboard_id,video_id,videos!inner(social_account_id)' as 'leaderboard_id,video_id')
      .in('leaderboard_id', boardIds).in('videos.social_account_id' as 'video_id', accountIds)
      .order('id').range(offset, offset + 999)
    if (error) throw error
    for (const row of data ?? []) excluded.get(row.leaderboard_id)?.add(row.video_id)
    if (!data || data.length < 1000) break
  }

  const rows = participants.flatMap(participant => {
    const board = boards?.find(b => b.id === participant.leaderboard_id)
    const own = accounts.filter(a => a.clipper_profile_id === participant.clipper_profile_id)
    if (!board || own.length === 0) return []
    return [{
      leaderboard_id: participant.leaderboard_id, participant_id: participant.id, period_key: HISTORY_PERIOD,
      ...historyMetrics(own.filter(a => board.platforms.includes(a.provider)).flatMap(a => videos.get(a.id) ?? []),
        excluded.get(participant.leaderboard_id) ?? new Set()),
      rank: null, previous_rank: null, computed_at: now,
    }]
  })
  if (rows.length === 0) return
  const { error } = await admin.from('leaderboard_entries')
    .upsert(rows, { onConflict: 'leaderboard_id,participant_id,period_key' })
  if (error) throw error
}
