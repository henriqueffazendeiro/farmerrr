import 'server-only'
import { cache } from 'react'

import * as board from '@/lib/db/board'
import * as queries from '@/lib/db/queries'
import { supabaseConfigured } from '@/lib/config/env'
import { DEMO_ID, DEMO_SLUG, SANDBOX_SLUG, demoLeaderboard, demoCreator, demoClippers, demoRewards, demoVideos } from './demo'
import { ALL_TIME, currentPeriodKey, periodBounds } from '@/lib/period'
import type { Leaderboard } from '@/lib/db/types'

export const isDemoLeaderboard = (id: string) => !supabaseConfigured && id === DEMO_ID

/** Gerador pseudoaleatório com semente (o mesmo texto dá sempre os mesmos números). */
function seeded(text: string) {
  let seed = 2166136261
  for (const char of text) { seed ^= char.charCodeAt(0); seed = Math.imul(seed, 16777619) }
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
}

/**
 * Demo (streamer-demo): se o mês atual ainda não tem clips reais, inventa-o só para mostrar.
 * Usa parte dos clips e os clippers reais da demo, com datas espalhadas desde o início do mês até agora e views novas
 * (50% a 150% das reais). Classificação, totais, estatísticas e perfis dos clippers saem todos destes vídeos.
 * Nada é guardado na base de dados; assim que houver clips reais no mês, passam a ser esses os mostrados.
 */
const sandboxMonth = cache(async function sandboxMonth(periodKey: string) {
  const lb = await getLeaderboardBySlug(SANDBOX_SLUG)
  if (!lb || periodKey !== currentPeriodKey(lb)) return null
  if ((await board.getVideos(lb, { periodKey, limit: 1 })).length) return null
  const [history, people] = await Promise.all([board.getVideos(lb, { periodKey: ALL_TIME, limit: 1000 }), board.getClippers(lb.id, ALL_TIME)])
  if (!history.length) return null
  const from = periodBounds(lb, periodKey).from.getTime(), now = Date.now()
  // Cerca de 1/3 dos clips de sempre, para o mês ter um tamanho parecido com um mês real.
  const picked = history.filter(video => !video.excluded && seeded(`pick|${video.id}|${periodKey}`)() < 0.35)
  const videos: board.VideoRow[] = (picked.length ? picked : history.slice(0, 20)).map(video => {
    const random = seeded(`${video.id}|${periodKey}`)
    const views = Math.max(800, Math.round(video.latest_views * (0.5 + random())))
    const ratio = views / Math.max(1, video.latest_views)
    return { ...video, published_at: new Date(from + random() * Math.max(0, now - from)).toISOString(), latest_views: views,
      latest_likes: Math.round(video.latest_likes * ratio), latest_comments: Math.round(video.latest_comments * ratio),
      latest_shares: Math.round(video.latest_shares * ratio) }
  }).sort((a, b) => b.latest_views - a.latest_views)
  const clippers: board.ClipperRow[] = people.map(person => {
    const own = videos.filter(video => video.participantId === person.participantId)
    const totalViews = own.reduce((sum, video) => sum + video.latest_views, 0)
    return { ...person, totalViews, totalLikes: own.reduce((sum, video) => sum + video.latest_likes, 0), videoCount: own.length,
      avgViews: own.length ? Math.round(totalViews / own.length) : 0, bestVideoId: own[0]?.id ?? null, rank: null, previousRank: null }
  }).sort((a, b) => b.totalViews - a.totalViews)
  let rank = 0
  for (const clipper of clippers) clipper.rank = clipper.status === 'active' && clipper.totalViews > 0 ? ++rank : null
  const active = clippers.filter(clipper => clipper.rank != null)
  const total_views = active.reduce((sum, clipper) => sum + clipper.totalViews, 0)
  const total_clips = active.reduce((sum, clipper) => sum + clipper.videoCount, 0)
  return { videos, clippers, totals: { total_views, total_clips, active_clippers: active.length,
    total_likes: active.reduce((sum, clipper) => sum + clipper.totalLikes, 0), avg_views: total_clips ? Math.round(total_views / total_clips) : 0 } }
})

/** Mês inventado da demo, se este pedido for dela (ver sandboxMonth). */
async function sandboxData(id: string, periodKey: string) {
  if (!supabaseConfigured || !/^\d{4}-\d{2}$/.test(periodKey)) return null
  const sandbox = await getLeaderboardBySlug(SANDBOX_SLUG)
  return sandbox?.id === id ? sandboxMonth(periodKey) : null
}

export const getLeaderboardBySlug = cache(async function getLeaderboardBySlug(slug: string) {
  if (!supabaseConfigured) return slug === DEMO_SLUG ? demoLeaderboard() : null
  return board.getLeaderboardBySlug(slug)
})

export async function getCreatorOf(lb: Parameters<typeof board.getCreatorOf>[0]) {
  return isDemoLeaderboard(lb.id) ? demoCreator() : board.getCreatorOf(lb)
}

export async function getClippers(id: string, periodKey: string) {
  if (isDemoLeaderboard(id)) return demoClippers(periodKey)
  return (await sandboxData(id, periodKey))?.clippers ?? board.getClippers(id, periodKey)
}

export async function getRewards(leaderboard: Pick<Leaderboard, 'id' | 'blur_rewards'>) {
  return isDemoLeaderboard(leaderboard.id) ? demoRewards() : queries.getPublicRewards(leaderboard)
}

export async function getLeaderboardTotals(id: string, periodKey: string) {
  if (!isDemoLeaderboard(id)) return (await sandboxData(id, periodKey))?.totals ?? queries.getLeaderboardTotals(id, periodKey)
  const rows = demoClippers(periodKey)
  const total_views = rows.reduce((sum, row) => sum + row.totalViews, 0)
  const total_clips = rows.reduce((sum, row) => sum + row.videoCount, 0)
  return { total_views, total_clips, active_clippers: rows.length,
    total_likes: rows.reduce((sum, row) => sum + row.totalLikes, 0),
    avg_views: Math.round(total_views / total_clips) }
}

export async function getVideos(lb: Parameters<typeof board.getVideos>[0], options: Parameters<typeof board.getVideos>[1]) {
  if (!isDemoLeaderboard(lb.id)) {
    const sandbox = await sandboxData(lb.id, options.periodKey)
    if (!sandbox) return board.getVideos(lb, options)
    let videos = sandbox.videos
    if (options.participantId) videos = videos.filter(video => video.participantId === options.participantId)
    if (options.orderBy === 'date') videos = [...videos].sort((a, b) => b.published_at.localeCompare(a.published_at))
    return videos.slice(0, options.limit ?? 24)
  }
  let videos = demoVideos(options.periodKey)
  if (options.participantId) videos = videos.filter(video => video.participantId === options.participantId)
  if (options.orderBy === 'date') videos.sort((a, b) => b.published_at.localeCompare(a.published_at))
  return videos.slice(0, options.limit ?? 24)
}
