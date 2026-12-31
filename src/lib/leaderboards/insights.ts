import 'server-only'
import { getCreatorOf, getLeaderboardBySlug, getRewards, getVideos } from '@/lib/leaderboards/public-data'
import { getCurrentUser } from '@/lib/supabase/server'
import { SANDBOX_SLUG } from '@/lib/leaderboards/demo'
import { ALL_TIME, currentPeriodKey, periodBounds } from '@/lib/period'
import type { VideoRow } from '@/lib/db/board'

export type InsightPoint = { key: string; label: string; views: number; likes: number; clips: number }

export type CompetitionInsights = {
  unit: 'day' | 'month'
  /** Meses que se podem escolher na aba (mais recente primeiro) e, no fim, o histórico. */
  periods: string[]
  /** Valores por dia (ou mês, no histórico). Views, likes e clips do que foi publicado nesse dia. */
  points: InsightPoint[]
  /** Mês a decorrer: os dias que ainda faltam, com os clips do mesmo dia do mês anterior (barras cinzentas de referência). */
  upcoming: { label: string; clips: number }[]
  totals: { views: number; likes: number; clips: number }
  /** Soma dos prémios em dinheiro (para o custo por 1000 views). null: sem prémios, quantias ocultas ou histórico. */
  prize: { cents: number; currency: string } | null
  /** Views do mês anterior até ao mesmo dia (para comparar o custo por 1000 views). */
  previousViews: number | null
  /** Variação face ao mês anterior, até ao mesmo dia do mês (0,5 = +50%). null: sem mês anterior para comparar. */
  changes: { views: number | null; likes: number | null; clips: number | null }
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const DAY = 86_400_000

/** '2026-11-05' no fuso da competição. */
function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

const labelOf = (key: string) => {
  const [, month, day] = key.split('-').map(Number)
  return day ? `${day} ${MONTHS[month - 1]}` : `${MONTHS[month - 1]} ${key.slice(2, 4)}`
}

const sum = (videos: VideoRow[], field: 'latest_views' | 'latest_likes') => videos.reduce((total, video) => total + video[field], 0)

/** Estatísticas da competição ao longo do período, só para o dono da página (null para os outros). */
export async function loadCompetitionInsights(slug: string, periodKey: string): Promise<CompetitionInsights | null> {
  const lb = await getLeaderboardBySlug(slug)
  if (!lb) return null
  // Só o streamer (dono da página) vê as estatísticas. Na página de demonstração, toda a gente.
  if (lb.slug !== SANDBOX_SLUG) {
    const [creator, user] = await Promise.all([getCreatorOf(lb), getCurrentUser()])
    if (!user || !creator || user.id !== creator.owner_id) return null
  }
  const tz = lb.timezone || 'Europe/Lisbon'
  // Todos os meses desde o início da competição (não só o atual, como nos separadores da página).
  // Competições mensais: só meses (sem "De sempre"). Só as antigas, sem meses, ficam com o período único.
  const periods: string[] = lb.period_mode === 'monthly' ? [] : [ALL_TIME]
  if (lb.period_mode === 'monthly') {
    const current = currentPeriodKey(lb)
    let key = dayKey(new Date(lb.starts_at), tz).slice(0, 7)
    while (key <= current && periods.length < 37) {
      periods.unshift(key)
      const [year, month] = key.split('-').map(Number)
      key = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
    }
    // Competição que só começa num mês seguinte: mostra o mês atual, a zeros.
    if (!periods.length) periods.push(current)
  }
  if (!periods.includes(periodKey)) return null
  const unit = periodKey === ALL_TIME ? 'month' : 'day'

  // Mês anterior, para a percentagem no canto de cada gráfico (no histórico não há comparação).
  let previousKey: string | null = null
  if (periodKey !== ALL_TIME) {
    const [year, month] = periodKey.split('-').map(Number)
    previousKey = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
    const bounds = periodBounds(lb, previousKey)
    if (bounds.from >= bounds.to) previousKey = null
  }

  const [videos, previousVideos, rewards] = await Promise.all([
    getVideos(lb, { periodKey, limit: 5000, orderBy: 'views' }),
    previousKey ? getVideos(lb, { periodKey: previousKey, limit: 5000, orderBy: 'views' }) : Promise.resolve([]),
    getRewards(lb),
  ])
  const counted = videos.filter(video => !video.excluded)

  // Eixo do tempo: todos os dias do mês até hoje, ou todos os meses desde o primeiro clip.
  const { from, to } = periodBounds(lb, periodKey)
  // "to" é a meia-noite do mês seguinte: o último instante do mês é 1 ms antes.
  const end = new Date(Math.min(to.getTime() - 1, Date.now()))
  const keys: string[] = []
  if (unit === 'day') {
    for (let at = from.getTime(); at < end.getTime() + DAY; at += DAY) {
      const key = dayKey(new Date(Math.min(at, end.getTime())), tz)
      if (!keys.includes(key)) keys.push(key)
    }
    if (!keys.length) keys.push(dayKey(new Date(), tz))
  } else {
    // "De sempre" conta todos os clips dos clippers (como a tabela), por isso o eixo começa no mais antigo.
    let key = [lb.starts_at, ...counted.map(video => video.published_at)].map(value => dayKey(new Date(value), tz).slice(0, 7)).sort()[0]
    const last = dayKey(end, tz).slice(0, 7)
    while (key <= last && keys.length < 60) {
      keys.push(key)
      const [year, month] = key.split('-').map(Number)
      key = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
    }
  }
  const bucketOf = (value: string) => { const key = dayKey(new Date(value), tz); return unit === 'day' ? key : key.slice(0, 7) }

  const points: InsightPoint[] = keys.map(key => ({ key, label: labelOf(key), views: 0, likes: 0, clips: 0 }))
  const byKey = new Map(points.map(point => [point.key, point]))
  for (const video of counted) {
    const point = byKey.get(bucketOf(video.published_at))
    if (!point) continue
    point.views += video.latest_views
    point.likes += video.latest_likes
    point.clips += 1
  }

  const viewsTotal = sum(counted, 'latest_views')

  // Comparação justa a meio do mês: o mês anterior só até ao mesmo dia (ex.: 1–28 de outubro contra 1–28 de novembro).
  const previousFrom = previousKey ? periodBounds(lb, previousKey).from.getTime() : 0
  const elapsed = end.getTime() - from.getTime()
  const sameStretch = previousVideos.filter(video => !video.excluded && new Date(video.published_at).getTime() - previousFrom <= elapsed)
  const change = (now: number, before: number) => before > 0 ? (now - before) / before : null
  const changes = {
    views: change(viewsTotal, sum(sameStretch, 'latest_views')),
    likes: change(sum(counted, 'latest_likes'), sum(sameStretch, 'latest_likes')),
    clips: change(counted.length, sameStretch.length),
  }

  const cash = rewards.filter(reward => reward.amount_cents != null && reward.amount_cents > 0)
  const hidden = lb.blur_rewards || rewards.some(reward => reward.amount_hidden)
  const prize = periodKey !== ALL_TIME && !hidden && cash.length > 0
    ? { cents: cash.reduce((total, reward) => total + (reward.amount_cents ?? 0), 0), currency: cash[0].currency ?? 'EUR' } : null
  const previousViews = previousKey ? sum(sameStretch, 'latest_views') : null

  // Dias do mês que ainda não aconteceram, com a altura do mesmo dia no mês anterior (0 se esse mês não tinha esse dia).
  const upcoming: CompetitionInsights['upcoming'] = []
  // (o "to" do mês a decorrer é agora, por isso conta-se pelo calendário; competições já terminadas não têm dias por vir).
  if (unit === 'day' && periodKey === currentPeriodKey(lb) && (!lb.ends_at || new Date(lb.ends_at).getTime() > Date.now())) {
    const previousByDay = new Map<number, number>()
    for (const video of previousVideos) {
      if (video.excluded) continue
      const day = Number(dayKey(new Date(video.published_at), tz).slice(8))
      previousByDay.set(day, (previousByDay.get(day) ?? 0) + 1)
    }
    const today = dayKey(end, tz)
    const [year, month] = periodKey.split('-').map(Number)
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    for (let day = Number(today.slice(8)) + 1; day <= lastDay; day++) {
      upcoming.push({ label: labelOf(`${periodKey}-${String(day).padStart(2, '0')}`), clips: previousByDay.get(day) ?? 0 })
    }
  }

  return {
    unit, periods, points, upcoming, changes, prize, previousViews,
    totals: { views: viewsTotal, likes: sum(counted, 'latest_likes'), clips: counted.length },
  }
}
