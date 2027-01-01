import { NextResponse } from 'next/server'
import type { LiveClip } from '@/components/lives/live-clips'
import { SANDBOX_SLUG } from '@/lib/leaderboards/demo'
import { getClippers, getLeaderboardBySlug, getLeaderboardTotals, getVideos } from '@/lib/leaderboards/public-data'
import { availablePeriods } from '@/lib/period'

export type DemoShowcase = {
  views: number; clips: number; followers: number; likes: number
  top: LiveClip[]
}

/**
 * Os números da streamer-demo para a página inicial, com as mesmas funções e o mesmo período que a página dela usa,
 * para baterem certo. À parte da página inicial, para esta continuar estática. Só serve a demo, nunca outra página.
 */
export async function GET() {
  const leaderboard = await getLeaderboardBySlug(SANDBOX_SLUG)
  if (!leaderboard) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const periodKey = availablePeriods(leaderboard)[0]
  const [clippers, totals, videos] = await Promise.all([
    getClippers(leaderboard.id, periodKey), getLeaderboardTotals(leaderboard.id, periodKey),
    getVideos(leaderboard, { periodKey, limit: 10, orderBy: 'views' }),
  ])
  const avatars = new Map(clippers.map(row => [row.participantId, row.avatarUrl]))
  const data: DemoShowcase = {
    views: totals.total_views, clips: totals.total_clips, likes: totals.total_likes,
    followers: clippers.filter(row => row.status === 'active').reduce((sum, row) => sum + (row.followerCount ?? 0), 0),
    top: videos.map(video => ({
      id: video.id, liveDate: '', title: video.caption ?? 'Clip sem título', thumbnail: video.thumbnail_url,
      author: video.username ?? '', authorName: video.clipperName,
      avatar: video.participantId ? avatars.get(video.participantId) ?? null : null, publishedAt: video.published_at,
      views: video.latest_views, likes: video.latest_likes, comments: video.latest_comments, shares: video.latest_shares, url: null,
    })),
  }
  return NextResponse.json(data, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' } })
}
