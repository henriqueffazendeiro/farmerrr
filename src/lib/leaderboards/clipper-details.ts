import 'server-only'
import { getClippers, getLeaderboardBySlug, getVideos, getWeek, isDemoLeaderboard } from '@/lib/leaderboards/public-data'
import { createAdminClient } from '@/lib/supabase/admin'
import { availablePeriods, WEEK_PERIOD } from '@/lib/period'

/**
 * Ganhos do clipper nesta competição: prémios já pagos pelo streamer (pelo site ou à mão), pelo valor do prémio.
 * null quando o streamer oculta as quantias dos prémios.
 */
async function earningsOf(participantId: string) {
  // select('*'): funciona antes e depois da coluna fee_cents existir.
  const { data, error } = await createAdminClient().from('prize_payouts').select('*')
    .eq('participant_id', participantId).in('status', ['available', 'transferring', 'paid'])
  if (error) return 0
  return (data ?? []).reduce((sum, row) => sum + row.amount_cents + (row.fee_cents ?? 0), 0)
}

async function discordOf(clipperProfileId: string) {
  const { data, error } = await createAdminClient().from('clipper_profiles').select('discord').eq('id', clipperProfileId).maybeSingle()
  return error ? null : data?.discord ?? null
}

/** Clips por página no perfil do clipper: abre com 60 e carrega mais 60 de cada vez, ao chegar ao fim da lista. */
export const CLIPS_PAGE = 60
export type ClipOrder = 'views' | 'recent'

type Board = NonNullable<Awaited<ReturnType<typeof getLeaderboardBySlug>>>

async function boardFor(slug: string, periodKey: string) {
  const leaderboard = await getLeaderboardBySlug(slug)
  if (!leaderboard || (periodKey !== WEEK_PERIOD && !availablePeriods(leaderboard).includes(periodKey))) return null
  return leaderboard
}

/** Página pública: a resposta é igual para toda a gente e pode ficar na cache da Vercel. As outras só o dono as vê. */
const isShared = (leaderboard: Board) => leaderboard.is_public && leaderboard.status !== 'draft'

const clippersOf = (leaderboard: Board, periodKey: string) =>
  periodKey === WEEK_PERIOD ? getWeek(leaderboard).then(data => data.clippers) : getClippers(leaderboard.id, periodKey)

async function videosPage(leaderboard: Board, participantId: string, periodKey: string, order: ClipOrder, offset: number) {
  const end = offset + CLIPS_PAGE
  const videos = periodKey === WEEK_PERIOD
    ? (await getWeek(leaderboard)).videos.filter(video => video.participantId === participantId)
      .sort(order === 'recent' ? (a, b) => b.published_at.localeCompare(a.published_at) : (a, b) => b.latest_views - a.latest_views)
    : await getVideos(leaderboard, { periodKey, participantId, limit: end + 1, orderBy: order === 'recent' ? 'date' : 'views' })
  return { videos: videos.slice(offset, end), hasMore: videos.length > end }
}

export async function loadClipperDetails(slug: string, participantId: string, periodKey: string) {
  const leaderboard = await boardFor(slug, periodKey)
  if (!leaderboard) return null
  const demo = isDemoLeaderboard(leaderboard.id)
  // Em paralelo: os vídeos e os ganhos não dependem da validação do clipper.
  const [rows, page, earnings] = await Promise.all([
    clippersOf(leaderboard, periodKey),
    videosPage(leaderboard, participantId, periodKey, 'views', 0),
    demo ? Promise.resolve(0) : earningsOf(participantId),
  ])
  const clipper = rows.find(row => row.participantId === participantId && row.status === 'active')
  if (!clipper) return null
  const discord = demo ? null : await discordOf(clipper.clipperProfileId)
  return { shared: isShared(leaderboard), clipper, videos: page.videos, hasMore: page.hasMore, earningsCents: leaderboard.blur_rewards ? null : earnings, discord }
}

/** Mais clips do perfil (ou a primeira página dos recentes): só de um clipper ativo nesta competição. */
export async function loadClipperVideos(slug: string, participantId: string, periodKey: string, order: ClipOrder, offset: number) {
  const leaderboard = await boardFor(slug, periodKey)
  if (!leaderboard) return null
  const [rows, page] = await Promise.all([clippersOf(leaderboard, periodKey), videosPage(leaderboard, participantId, periodKey, order, offset)])
  return rows.some(row => row.participantId === participantId && row.status === 'active') ? { ...page, shared: isShared(leaderboard) } : null
}
