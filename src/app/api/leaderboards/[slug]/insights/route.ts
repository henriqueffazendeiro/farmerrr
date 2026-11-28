import { NextResponse } from 'next/server'
import { loadCompetitionInsights } from '@/lib/leaderboards/insights'

// Estatísticas da competição (aba aberta ao clicar nos cartões do topo). GET para poder ser pedido ao passar o rato.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const periodKey = new URL(request.url).searchParams.get('periodo') ?? ''
  const insights = await loadCompetitionInsights(slug, periodKey)
  if (!insights) return NextResponse.json({ error: 'Competição indisponível' }, { status: 404 })
  return NextResponse.json(insights, { headers: { 'Cache-Control': 'private, max-age=30' } })
}
