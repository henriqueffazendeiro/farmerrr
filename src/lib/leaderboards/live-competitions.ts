import 'server-only'
import { readClient, remember } from '@/lib/supabase/public-reader'
import { supabaseConfigured } from '@/lib/config/env'
import { currentPeriodKey } from '@/lib/period'
import { POSTERS } from './posters'

export type LiveCompetition = {
  slug: string
  name: string
  /** Total em prémios; null quando o streamer o mantém escondido. */
  prizeCents: number | null
  currency: string
  clippers: number
  clips: number
  views: number
}


function check<T extends { error: { message: string } | null }>(result: T) {
  if (result.error) throw new Error(result.error.message)
  return result
}

/** As competições escolhidas que estejam a decorrer, públicas e com prémios, das mais vistas para as menos vistas. Só dados públicos. */
export async function getLiveCompetitions(): Promise<LiveCompetition[]> {
  if (!supabaseConfigured) return []
  try {
    return await remember('live-competitions', 5 * 60_000, load)
  } catch (error) {
    console.error('[live competitions]', error instanceof Error ? error.message : error)
    return []
  }
}

async function load(): Promise<LiveCompetition[]> {
  const db = await readClient()
  const now = new Date().toISOString()
  const { data } = check(await db.from('leaderboards')
    .select('id,slug,name,timezone,period_mode,status,ends_at')
    .eq('is_public', true).eq('status', 'active').lte('starts_at', now)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .in('slug', Object.keys(POSTERS)))
  const boards = data ?? []
  if (!boards.length) return []

  const rewards = check(await db.from('rewards_public').select('leaderboard_id,amount_cents,amount_hidden,currency').in('leaderboard_id', boards.map(board => board.id)))

  const competitions = await Promise.all(boards.map(async board => {
    const prizes = (rewards.data ?? []).filter(reward => reward.leaderboard_id === board.id)
    const hidden = prizes.some(prize => prize.amount_hidden)
    const prizeCents = prizes.reduce((sum, prize) => sum + (prize.amount_cents ?? 0), 0)
    if (!hidden && prizeCents <= 0) return []
    const [participants, totals] = await Promise.all([
      db.from('leaderboard_participants').select('id', { count: 'exact', head: true }).eq('leaderboard_id', board.id).eq('status', 'active').then(check),
      db.rpc('leaderboard_totals', { p_leaderboard_id: board.id, p_period_key: currentPeriodKey(board) }).then(check),
    ])
    return [{
      slug: board.slug, name: board.name,
      prizeCents: hidden ? null : prizeCents, currency: prizes[0]?.currency ?? 'EUR',
      clippers: participants.count ?? 0, clips: Number(totals.data?.[0]?.total_clips ?? 0), views: Number(totals.data?.[0]?.total_views ?? 0),
    }]
  }))
  return competitions.flat()
    .sort((a, b) => b.views - a.views || b.clippers - a.clippers || (b.prizeCents ?? 0) - (a.prizeCents ?? 0))
}
