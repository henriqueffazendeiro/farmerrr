import 'server-only'
import { cache } from 'react'

import * as board from '@/lib/db/board'
import * as queries from '@/lib/db/queries'
import { supabaseConfigured } from '@/lib/config/env'
import { DEMO_ID, DEMO_SLUG, SANDBOX_SLUG, demoLeaderboard, demoCreator, demoClippers, demoRewards, demoVideos } from './demo'
import { ALL_TIME, currentPeriodKey, periodBounds } from '@/lib/period'
import type { Leaderboard } from '@/lib/db/types'
import type { Live } from '@/components/lives/scale'
import { ratingOpen } from '@/lib/lives/ratings'
import { prizeTitle, type PaidPrizeMonth } from '@/lib/prizes/payments'

export const isDemoLeaderboard = (id: string) => !supabaseConfigured && id === DEMO_ID

/** Gerador pseudoaleatório com semente (o mesmo texto dá sempre os mesmos números). */
function seeded(text: string) {
  let seed = 2166136261
  for (const char of text) { seed ^= char.charCodeAt(0); seed = Math.imul(seed, 16777619) }
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
}

const dayKey = (time: number, timezone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(time))

/**
 * Demo (streamer-demo): dias com live inventada nos últimos 10 dias (sem hoje, ontem sempre), sempre os mesmos para o mesmo dia.
 * Andam com o calendário, por isso a demo tem sempre lives recentes. Nada vai para a base de dados.
 */
function sandboxLiveDays(timezone: string, now = Date.now()) {
  return Array.from({ length: 10 }, (_, i) => dayKey(now - (10 - i) * 86400000, timezone))
    .filter((day, i) => i === 9 || seeded(`live|${day}`)() < 0.7) // ontem tem sempre live
}

const sandboxTitles = ['Noite de ranked', 'Reagir aos vossos clips', 'Torneio com a malta', 'Speedrun até às 4 da manhã', 'Q&A sem filtros',
  'Primeira vez neste jogo', 'Desafios do chat', 'Rage quit histórico', 'Just chatting com convidado', 'Terror às escuras',
  'Duo com amigos', 'Domingo calmo', 'A live mais caótica do mês', 'Tentar ganhar 10 seguidas']

/** Demo (streamer-demo): junta às lives guardadas as inventadas dos últimos dias (ver sandboxLiveDays), sem repetir dias. */
export function withSandboxLives(lives: Live[], timezone: string): Live[] {
  const taken = new Set(lives.map(live => live.date))
  const invented = sandboxLiveDays(timezone).filter(day => !taken.has(day)).map((date): Live => {
    const random = seeded(`live-info|${date}`)
    return { date, title: sandboxTitles[Math.floor(random() * sandboxTitles.length)], platform: 'twitch',
      thumbnail: `/demo/lives/live-${1 + Math.floor(random() * 19)}.jpg`, vod: null,
      // Mesmo prazo de votação das lives reais; o voto fica só no browser (não há live na base de dados).
      open: ratingOpen(`${date}T21:00:00Z`, timezone),
      average: Math.round((6.4 + random() * 3.3) * 10) / 10, count: 40 + Math.floor(random() * 360), clips: [] }
  })
  return [...lives, ...invented].sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Demo (streamer-demo): se o mês atual ainda não tem clips reais, inventa-o só para mostrar.
 * Usa parte dos clips e os clippers reais da demo, com datas espalhadas desde o início do mês até agora e views novas
 * (com dias fortes e fracos e alguns clips virais, para não parecer artificial). Cerca de 2/3 ficam com a hashtag de uma live recente (#DD/MM) e publicados depois dela. Classificação, totais, estatísticas e perfis dos clippers saem todos destes vídeos.
 * Nada é guardado na base de dados; assim que houver clips reais no mês, passam a ser esses os mostrados.
 */
const sandboxMonth = cache(async function sandboxMonth(periodKey: string) {
  const lb = await getLeaderboardBySlug(SANDBOX_SLUG)
  if (!lb || periodKey !== currentPeriodKey(lb)) return null
  if ((await board.getVideos(lb, { periodKey, limit: 1 })).length) return null
  const [history, people] = await Promise.all([board.getVideos(lb, { periodKey: ALL_TIME, limit: 1000 }), board.getClippers(lb.id, ALL_TIME)])
  if (!history.length) return null
  const from = periodBounds(lb, periodKey).from.getTime(), now = Date.now()
  const liveDays = sandboxLiveDays(lb.timezone || 'Europe/Lisbon', now)
  // Cerca de 1/3 dos clips de sempre, para o mês ter um tamanho parecido com um mês real.
  const picked = history.filter(video => !video.excluded && seeded(`pick|${video.id}|${periodKey}`)() < 0.35)
  // Dias com "peso" diferente (uns fortes, outros quase parados) e alguns clips virais, para as curvas não saírem retas.
  const DAY = 86400000
  const dayCount = Math.max(1, Math.ceil((now - from) / DAY))
  const weights = Array.from({ length: dayCount }, (_, k) => 0.45 + seeded(`dia|${periodKey}|${k}`)() ** 2 * 2)
  /** Um instante num dia sorteado pelos pesos, depois de `after` e nunca depois de agora. */
  const pickTime = (random: () => number, after: number) => {
    const first = Math.max(0, Math.floor((after - from) / DAY))
    const total = weights.slice(first).reduce((sum, weight) => sum + weight, 0)
    let target = random() * total, k = first
    while (k < dayCount - 1 && target > weights[k]) target -= weights[k++]
    const start = Math.max(after, from + k * DAY), end = Math.min(now, from + (k + 1) * DAY)
    return start + random() * Math.max(0, end - start)
  }
  const videos: board.VideoRow[] = (picked.length ? picked : history.slice(0, 20)).map(video => {
    const random = seeded(`${video.id}|${periodKey}`)
    const day = liveDays.length && random() < 0.65 ? liveDays[Math.floor(random() * liveDays.length)] : null
    const after = day ? Math.max(from, new Date(`${day}T21:00:00Z`).getTime()) : from
    const published = pickTime(random, after)
    // Views: a maioria entre 20% e 120% das reais, de vez em quando um clip que rebenta (até ~6×); dias fortes rendem mais.
    const dayWeight = weights[Math.min(dayCount - 1, Math.max(0, Math.floor((published - from) / DAY)))]
    const viral = random() < 0.08 ? 2.5 + random() * 3.5 : 0.2 + random()
    const views = Math.max(800, Math.round(video.latest_views * viral * (0.6 + dayWeight / 3)))
    const ratio = views / Math.max(1, video.latest_views)
    const [, month, date] = day?.split('-').map(Number) ?? []
    const caption = day ? `${(video.caption ?? 'Clip da live').replace(/\s*#\d{1,2}[/\-._]\d{1,2}(?!\d)/g, '')} #${date}/${month}` : video.caption
    return { ...video, caption, published_at: new Date(published).toISOString(), latest_views: views,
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

/**
 * Demo: histórico de prémios inventado (os três meses anteriores), para a página Prémios não aparecer vazia.
 * Os vencedores são os clippers da própria demo, para os nomes e as fotos baterem certo com o ranking.
 */
export function sandboxPaidMonths(clippers: { displayName: string; avatarUrl: string | null }[], timezone: string): PaidPrizeMonth[] {
  const people = clippers.filter((row, i, all) => all.findIndex(other => other.displayName === row.displayName) === i)
  if (people.length < 3) return []
  const [year, month] = currentPeriodKey({ period_mode: 'monthly', timezone }).split('-').map(Number)
  const plans = [
    { amounts: [50000, 30000, 20000], order: [0, 1, 2], method: 'stripe' as const, statuses: ['available', 'paid', 'paid'] as const },
    { amounts: [50000, 30000, 20000], order: [1, 0, 3], method: 'stripe' as const, statuses: ['paid', 'paid', 'paid'] as const },
    { amounts: [30000, 15000, 5000], order: [2, 4, 0], method: 'manual' as const, statuses: ['paid', 'paid', 'paid'] as const },
  ]
  return plans.map((plan, i) => {
    const date = new Date(Date.UTC(year, month - 2 - i, 1))
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
    const prizesCents = plan.amounts.reduce((sum, amount) => sum + amount, 0)
    return {
      id: `demo-paid-${key}`, title: prizeTitle(key), method: plan.method,
      paidAt: new Date(Date.UTC(year, month - 1 - i, 3, 18)).toISOString(),
      prizesCents, feeCents: plan.method === 'stripe' ? Math.round(prizesCents * 0.05) : 0, currency: 'EUR',
      winners: plan.amounts.map((amountCents, place) => {
        const person = people[plan.order[place] % people.length]
        return { position: place + 1, name: person.displayName, avatarUrl: person.avatarUrl, amountCents, status: plan.statuses[place] }
      }),
    }
  })
}
