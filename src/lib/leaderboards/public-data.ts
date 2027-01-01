import 'server-only'
import { cache } from 'react'

import * as board from '@/lib/db/board'
import * as queries from '@/lib/db/queries'
import { dayFormat } from '@/lib/format'
import { supabaseConfigured } from '@/lib/config/env'
import { DEMO_ID, DEMO_SLUG, SANDBOX_SLUG, demoLeaderboard, demoCreator, demoClippers, demoRewards, demoVideos } from './demo'
import { CLIP_COVERS, LIVE_COVERS } from './demo-covers'
import { ALL_TIME, availablePeriods, currentPeriodKey, periodBounds, weekStart } from '@/lib/period'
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

const dayKey = (time: number, timezone: string) => dayFormat(timezone).format(new Date(time))

/** Notas das lives da demo por dia da semana (domingo a sábado) e semana do mês, como na página inicial. Sem notas = folga. */
const SANDBOX_SCORES: (number[] | null)[] = [
  null,
  [8.4, 8.6, 8.3, 6.8, 8.4],
  [6.9, 8.8, 8.6, 6.1, 7.8],
  null,
  [8.1, 7.9, 8.2, 7.7, 8.4],
  [7.7, 9, 10, 7.4, 8.2],
  [8, 10, 8.3, 8, 7.5],
]
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay()

/** Demo (streamer-demo): os dias com live, de `from` até ontem. Todos menos quartas e domingos. Nada vai para a base de dados. */
function sandboxLiveDays(from: string, timezone: string, now = Date.now()) {
  const yesterday = dayKey(now - 86400000, timezone), days: string[] = []
  for (let time = Date.parse(`${from}T12:00:00Z`); ; time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10)
    if (!(day <= yesterday)) return days
    if (SANDBOX_SCORES[weekdayOf(day)]) days.push(day)
  }
}
const sandboxStart = (lb: Pick<Leaderboard, 'starts_at' | 'timezone'>) => dayKey(Date.parse(lb.starts_at), lb.timezone || 'Europe/Lisbon')

/** Demo (streamer-demo): todas as lives, inventadas, desde o início da competição. Já vêm com a nota feita (não passam por withPerformance). */
export function sandboxLives(lb: Pick<Leaderboard, 'starts_at' | 'timezone'>): Live[] {
  const timezone = lb.timezone || 'Europe/Lisbon'
  return sandboxLiveDays(sandboxStart(lb), timezone).map((date, index): Live => {
    const [, month, day] = date.split('-').map(Number)
    // Cada mês começa noutra coluna, para os meses não serem todos iguais.
    const score = SANDBOX_SCORES[weekdayOf(date)]![(Math.floor((day - 1) / 7) + month + 3) % 5]
    const cover = LIVE_COVERS[index % LIVE_COVERS.length]
    return { date, startedAt: `${date}T21:00:00Z`, title: cover.title, platform: 'twitch', thumbnail: cover.image, vod: null,
      // Mesmo prazo de votação das lives reais; o voto fica só no browser (não há live na base de dados).
      open: ratingOpen(`${date}T21:00:00Z`, timezone),
      // Votos, média do streamer e desempenho iguais à nota, para scoreOf dar exatamente esse valor.
      average: score, prior: score, performance: (score - 4) / 6,
      count: 180 + Math.floor(seeded(`live-info|${date}`)() * 1500), clips: [] }
  })
}

/** A descrição com o # da live do dia `day` (substitui o que lá estiver). */
const tagCaption = (caption: string | null, day: string) =>
  `${(caption ?? 'Clip da live').replace(/\s*#\d{1,2}[/\-._]\d{1,2}(?!\d)/g, '')} #${Number(day.slice(8))}/${Number(day.slice(5, 7))}`

/**
 * Demo: a capa de exemplo de cada clip (não têm imagem) e, nos clips de sempre, a live a que pertence.
 * - Capas pela ordem de views (primeiro os do mês): os mais vistos têm capas diferentes e cada clip tem sempre a mesma.
 * - Lives: das duas semanas antes da publicação, a que tiver menos clips, para nenhuma ficar vazia.
 */
const sandboxDressing = cache(async function sandboxDressing() {
  const covers = new Map<string, string>(), days = new Map<string, string>()
  const lb = await getLeaderboardBySlug(SANDBOX_SLUG)
  if (!lb) return { covers, days }
  const timezone = lb.timezone || 'Europe/Lisbon'
  const [month, history] = await Promise.all([sandboxMonth(currentPeriodKey(lb)), board.getVideos(lb, { periodKey: ALL_TIME, limit: 1000 })])
  const current = new Set(month?.videos.map(video => video.id))
  ;[...new Set([...current, ...history.map(video => video.id)])].forEach((id, index) => covers.set(id, CLIP_COVERS[index % CLIP_COVERS.length]))
  const liveDays = sandboxLiveDays(sandboxStart(lb), timezone), used = new Map<string, number>()
  for (const video of history.filter(row => !current.has(row.id)).sort((a, b) => a.published_at.localeCompare(b.published_at))) {
    const published = Date.parse(video.published_at)
    const first = dayKey(published - 14 * 86400000, timezone), last = dayKey(published, timezone)
    const options = liveDays.filter(day => day >= first && day <= last)
    if (!options.length) continue
    const day = options.reduce((best, option) => ((used.get(option) ?? 0) < (used.get(best) ?? 0) ? option : best))
    used.set(day, (used.get(day) ?? 0) + 1)
    days.set(video.id, day)
  }
  return { covers, days }
})

/** Demo: põe a capa e, nos clips de sempre (`retag`), o # da live; os do mês já trazem o #. */
async function dressSandbox(videos: board.VideoRow[], retag: boolean) {
  const { covers, days } = await sandboxDressing()
  return videos.map(video => {
    const day = retag ? days.get(video.id) : undefined
    return { ...video, thumbnail_url: video.thumbnail_url ?? covers.get(video.id) ?? CLIP_COVERS[0], caption: day ? tagCaption(video.caption, day) : video.caption }
  })
}

/**
 * Demo (streamer-demo): se o mês atual ainda não tem clips reais, inventa-o só para mostrar.
 * Usa parte dos clips e os clippers reais da demo, com datas espalhadas desde o início do mês até agora e views novas
 * (com dias fortes e fracos e alguns clips virais, para não parecer artificial). Quase todos ficam com a hashtag de uma live do mês (#DD/MM) e publicados depois dela. Classificação, totais, estatísticas e perfis dos clippers saem todos destes vídeos.
 * Nada é guardado na base de dados; assim que houver clips reais no mês, passam a ser esses os mostrados.
 */
const sandboxMonth = cache(async function sandboxMonth(periodKey: string) {
  const lb = await getLeaderboardBySlug(SANDBOX_SLUG)
  if (!lb || periodKey !== currentPeriodKey(lb)) return null
  if ((await board.getVideos(lb, { periodKey, limit: 1 })).length) return null
  const [history, people] = await Promise.all([board.getVideos(lb, { periodKey: ALL_TIME, limit: 1000 }), board.getClippers(lb.id, ALL_TIME)])
  if (!history.length) return null
  const DAY = 86400000
  const from = periodBounds(lb, periodKey).from.getTime(), now = Date.now()
  const timezone = lb.timezone || 'Europe/Lisbon'
  // As lives do mês; nos primeiros dias, ainda as da semana anterior.
  const liveDays = sandboxLiveDays(dayKey(Math.min(from, now - 10 * DAY), timezone), timezone, now)
  // Cerca de 1/3 dos clips de sempre, para o mês ter um tamanho parecido com um mês real.
  const picked = history.filter(video => !video.excluded && seeded(`pick|${video.id}|${periodKey}`)() < 0.35)
  // Dias com "peso" diferente (uns fortes, outros quase parados) e alguns clips virais, para as curvas não saírem retas.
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
  const videos: board.VideoRow[] = (picked.length ? picked : history.slice(0, 20)).map((video, index) => {
    const random = seeded(`${video.id}|${periodKey}`)
    // Os primeiros dão três clips a cada live; os outros calham ao acaso.
    const lucky = random() < 0.65, pick = random()
    const day = !liveDays.length ? null : index < liveDays.length * 3 ? liveDays[index % liveDays.length] : lucky ? liveDays[Math.floor(pick * liveDays.length)] : null
    const after = day ? Math.max(from, new Date(`${day}T21:00:00Z`).getTime()) : from
    const published = pickTime(random, after)
    // Views: a maioria entre 20% e 120% das reais, de vez em quando um clip que rebenta (até ~6×); dias fortes rendem mais.
    const dayWeight = weights[Math.min(dayCount - 1, Math.max(0, Math.floor((published - from) / DAY)))]
    const viral = random() < 0.08 ? 2.5 + random() * 3.5 : 0.2 + random()
    const views = Math.max(800, Math.round(video.latest_views * viral * (0.6 + dayWeight / 3)))
    const ratio = views / Math.max(1, video.latest_views)
    const caption = day ? tagCaption(video.caption, day) : video.caption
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
    if (!sandbox) {
      const rows = await board.getVideos(lb, options)
      const demo = rows.length ? await getLeaderboardBySlug(SANDBOX_SLUG) : null
      return demo?.id === lb.id ? dressSandbox(rows, true) : rows
    }
    let videos = await dressSandbox(sandbox.videos, false)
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
 * Semana atual: as mesmas regras do mês (contam os clips publicados na semana, dentro das datas da competição),
 * mas somadas aqui a partir dos vídeos, porque a base de dados só guarda o mês e o "de sempre".
 */
export const getWeek = cache(async function getWeek(lb: Leaderboard) {
  const periods = availablePeriods(lb)
  const from = Math.max(weekStart(lb.timezone).getTime(), Date.parse(lb.starts_at))
  const to = lb.ends_at ? Math.min(Date.parse(lb.ends_at), Date.now()) : Date.now()
  // O mês chega, exceto quando a semana começou no mês anterior.
  const sources = periods[0] !== ALL_TIME && from < periodBounds(lb, periods[0]).from.getTime() ? periods : periods.slice(0, 1)
  const [people, ...lists] = await Promise.all([getClippers(lb.id, periods[0]),
    ...sources.map(periodKey => getVideos(lb, { periodKey, limit: 950, orderBy: 'date' }))])
  const unique = new Map<string, board.VideoRow>()
  for (const video of lists.flat()) {
    const published = Date.parse(video.published_at)
    if (!video.excluded && published >= from && published < to && !unique.has(video.id)) unique.set(video.id, video)
  }
  const videos = [...unique.values()].sort((a, b) => b.latest_views - a.latest_views)
  const clippers: board.ClipperRow[] = people.filter(person => person.status === 'active').map(person => {
    const own = videos.filter(video => video.participantId === person.participantId)
    const totalViews = own.reduce((sum, video) => sum + video.latest_views, 0)
    return { ...person, totalViews, totalLikes: own.reduce((sum, video) => sum + video.latest_likes, 0), videoCount: own.length,
      avgViews: own.length ? Math.round(totalViews / own.length) : 0, bestVideoId: own[0]?.id ?? null, rank: null, previousRank: null }
  })
  const total_views = clippers.reduce((sum, row) => sum + row.totalViews, 0)
  const total_clips = clippers.reduce((sum, row) => sum + row.videoCount, 0)
  return { videos, clippers, totals: { total_views, total_clips, active_clippers: clippers.filter(row => row.videoCount > 0).length,
    total_likes: clippers.reduce((sum, row) => sum + row.totalLikes, 0), avg_views: total_clips ? Math.round(total_views / total_clips) : 0 } }
})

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
