import 'server-only'
import { liveDateFor, type LiveClip } from '@/components/lives/live-clips'
import type { Live } from '@/components/lives/scale'
import type { Leaderboard } from '@/lib/db/types'
import { ALL_TIME, upcomingStart, WEEK_PERIOD } from '@/lib/period'
import { remember } from '@/lib/supabase/public-reader'
import { getClippers, getLeaderboardTotals, getVideos, getWeek } from './public-data'

/** Os números só mudam com a sincronização (de 10 em 10 minutos): não vale a pena refazer as contas em cada visita. */
const TTL_MS = 2 * 60_000

/** Totais somados dos vídeos, quando ainda não há ranking (a competição não começou). */
function videoTotals(videos: Awaited<ReturnType<typeof getVideos>>) {
  const total_views = videos.reduce((sum, video) => sum + video.latest_views, 0)
  return { total_views, total_clips: videos.length, active_clippers: new Set(videos.map(video => video.participantId)).size,
    total_likes: videos.reduce((sum, video) => sum + video.latest_likes, 0), avg_views: videos.length ? Math.round(total_views / videos.length) : 0 }
}

/** Ranking e totais de todos os períodos. */
async function loadDatasets(leaderboard: Leaderboard, periods: string[]) {
  // Carrega todos os períodos (mês atual, "de sempre" e esta semana) em paralelo,
  // para o cliente trocar de separador sem voltar ao servidor.
  // Antes de a competição começar, o ranking está a zero mas os cartões de cima mostram o que a comunidade já publicou.
  const openBoard = upcomingStart(leaderboard) ? { ...leaderboard, starts_at: new Date(0).toISOString() } : null
  const entries = await Promise.all([...periods.map(async period => {
    const [rows, periodTotals] = await Promise.all([getClippers(leaderboard.id, period),
      openBoard && period !== ALL_TIME ? getVideos(openBoard, { periodKey: period, limit: 5000, orderBy: 'date' }).then(videoTotals) : getLeaderboardTotals(leaderboard.id, period)])
    return [period, { clippers: rows.filter(c => c.status === 'active'), totals: periodTotals }] as const
  }), Promise.all([getWeek(leaderboard), openBoard ? getWeek(openBoard) : null]).then(([{ clippers, totals }, open]) => [WEEK_PERIOD, { clippers, totals: open?.totals ?? totals }] as const)])
  return Object.fromEntries(entries)
}

/**
 * Clips reais para o mural: os mais vistos de cada período (sem repetidos).
 * Para as lives vêm, à parte, todos os clips publicados desde a primeira live (ver liveDateFor): escolhidos por data e não
 * por views, senão os clips acabados de publicar (ainda com poucas views) ficavam de fora da última live.
 */
async function loadVideos(leaderboard: Leaderboard, periods: string[], lives: Live[], withLives: boolean, livesSince: string | undefined) {
  const lists = await Promise.all([...periods.map(period => getVideos(leaderboard, { periodKey: period, limit: 60, orderBy: 'views' })),
    withLives ? getVideos(leaderboard, { periodKey: ALL_TIME, since: livesSince, limit: 5000, orderBy: 'date' }) : Promise.resolve([])])
  // Fica a versão do primeiro período (o mês): na demo, o mês inventado traz datas e hashtags próprias.
  const unique = new Map<string, typeof lists[number][number]>()
  for (const video of lists.flat()) if (!unique.has(video.id)) unique.set(video.id, video)
  const all = [...unique.values()].sort((a, b) => b.latest_views - a.latest_views)
  const wall = new Set(lists.slice(0, periods.length).flat().map(video => video.id))
  return { all, wall, lives }
}

async function load(leaderboard: Leaderboard, { periods, lives, demo, demoPage }: Options) {
  const [datasets, videos] = await Promise.all([loadDatasets(leaderboard, periods),
    demo ? null : loadVideos(leaderboard, periods, lives, demoPage || lives.length > 0, demoPage ? undefined : lives[0]?.startedAt)])

  const avatars = new Map(Object.values(datasets).flatMap(set => set.clippers).map(row => [row.participantId, row.avatarUrl]))
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: leaderboard.timezone || 'Europe/Lisbon' })
  const clips: LiveClip[] = []
  // Cada live fica com os clips que têm o #dia dela e com os publicados até à live seguinte; o desempenho desses clips face às outras lives entra na nota.
  const byLiveDate = new Map<string, LiveClip[]>()
  for (const video of videos?.all ?? []) {
    const publishedAt = localDate.format(new Date(video.published_at))
    const clip: LiveClip = {
      providerVideoId: video.provider_video_id,
      id: video.id, liveDate: liveDateFor({ caption: video.caption, publishedAt: video.published_at, publishedOn: publishedAt }, lives), title: video.caption ?? 'Clip sem título', thumbnail: video.thumbnail_url,
      author: video.username ?? '', authorName: video.clipperName,
      avatar: video.participantId ? avatars.get(video.participantId) ?? null : null,
      publishedAt,
      views: video.latest_views, likes: video.latest_likes, comments: video.latest_comments, shares: video.latest_shares, url: video.url,
    }
    if (videos!.wall.has(video.id)) clips.push(clip)
    if (!clip.liveDate) continue
    const tagged = byLiveDate.get(clip.liveDate)
    if (tagged) tagged.push(clip)
    else byLiveDate.set(clip.liveDate, [clip])
  }
  return { datasets, clips, byLiveDate }
}

type Options = {
  periods: string[]
  /** As lives a que os clips se ligam (na demo, as inventadas). */
  lives: Live[]
  /** Demonstração sem base de dados. */
  demo: boolean
  /** A streamer-demo. */
  demoPage: boolean
  /** Ler sempre da base de dados: contas com sessão (o dono tem de ver logo o que mudou) e quem acabou de se inscrever. */
  fresh: boolean
}

/** Ranking, mural e clips por live da página do streamer: iguais para todos os visitantes, por isso partilhados entre eles. */
export function getPageData(leaderboard: Leaderboard, options: Options) {
  // Páginas privadas e rascunhos só se leem com a sessão do dono.
  if (options.fresh || options.demo || !leaderboard.is_public || leaderboard.status === 'draft') return load(leaderboard, options)
  const key = JSON.stringify(['page', leaderboard, upcomingStart(leaderboard), options.periods, options.lives.map(live => [live.date, live.startedAt])])
  return remember(key, TTL_MS, () => load(leaderboard, options))
}
