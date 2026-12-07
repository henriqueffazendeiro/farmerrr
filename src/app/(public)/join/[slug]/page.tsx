import type { Metadata } from 'next'
import { JoinContent } from '@/components/leaderboard/join-content'
import { getLeaderboardBySlug } from '@/lib/leaderboards/public-data'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ erro?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const leaderboard = await getLeaderboardBySlug(slug)
  return { title: leaderboard ? `Participar · ${leaderboard.name}` : 'Convite não encontrado' }
}

export default async function JoinPage({ params, searchParams }: Props) {
  const [{ slug }, { erro }] = await Promise.all([params, searchParams])
  return <main><JoinContent slug={slug} erro={erro} /></main>
}
