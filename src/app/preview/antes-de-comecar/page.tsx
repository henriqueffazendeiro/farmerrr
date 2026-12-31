import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { StreamerLeaderboard } from '@/components/leaderboard/streamer-leaderboard'
import { demoClippers, demoCreator, demoLeaderboard, demoRewards } from '@/lib/leaderboards/demo'
import type { ClipperRow } from '@/lib/db/board'
import { ALL_TIME, availablePeriods, currentPeriodEnd, WEEK_PERIOD } from '@/lib/period'

export const metadata: Metadata = { title: 'Pré-visualizar antes de começar', robots: { index: false, follow: false } }

const totalsOf = (clippers: ClipperRow[]) => ({ total_views: clippers.reduce((sum, c) => sum + c.totalViews, 0), total_likes: clippers.reduce((sum, c) => sum + c.totalLikes, 0),
  total_clips: clippers.reduce((sum, c) => sum + c.videoCount, 0), active_clippers: clippers.length, avg_views: 0 })

/**
 * Só em desenvolvimento: a página de quem escolheu começar no mês seguinte, ainda durante o mês atual.
 * ?como=streamer → vista pelo dono (com Prémios e Definições); sem nada, vista por um visitante.
 */
export default async function NotStartedPreviewPage({ searchParams }: { searchParams: Promise<{ como?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const { como } = await searchParams
  const asOwner = como === 'streamer'
  const base = demoLeaderboard()
  const start = currentPeriodEnd(base)!
  const leaderboard = { ...base, starts_at: start }
  const periods = availablePeriods(leaderboard)
  // Como na página verdadeira: antes do início, o ranking do mês e da semana está a zero; "De sempre" já tem os clips antigos.
  const history = demoClippers(ALL_TIME)
  const waiting = history.map(clipper => ({ ...clipper, totalViews: 0, totalLikes: 0, videoCount: 0, avgViews: 0, bestVideoId: null, previousRank: null }))
  // Os cartões de cima mostram o que a comunidade já publicou, mesmo sem ranking.
  const monthTotals = totalsOf(demoClippers(periods[0]))
  const datasets = Object.fromEntries([[periods[0], waiting], [WEEK_PERIOD, waiting], [ALL_TIME, history]]
    .map(([key, clippers]) => [key, { clippers, totals: key === ALL_TIME ? totalsOf(history) : monthTotals }]))
  return <StreamerLeaderboard leaderboard={leaderboard} creator={demoCreator()} datasets={datasets} clippers={waiting} totals={monthTotals}
    rewards={demoRewards()} periods={periods} periodKey={periods[0]} demo isOwner={asOwner} signedIn={asOwner}
    paidContent={asOwner ? <p>Ainda não entregaste prémios.</p> : undefined} settingsContent={asOwner ? <p>Definições</p> : undefined}
    clockTarget={start} notStarted />
}
