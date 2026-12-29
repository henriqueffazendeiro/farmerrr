import { NextResponse } from 'next/server'
import { loadClipperDetails, loadClipperVideos } from '@/lib/leaderboards/clipper-details'

// Rota GET (e não server action) para os pedidos correrem em paralelo
// e poderem ser feitos antecipadamente quando o rato passa por cima de um clipper.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; participantId: string }> }) {
  const { slug, participantId } = await params
  const search = new URL(request.url).searchParams
  const periodKey = search.get('periodo') ?? ''
  // Com ?ordem= e ?desde=: só a página seguinte de clips (60 de cada vez), na ordem pedida.
  const order = search.get('ordem')
  if (order !== null) {
    const offset = Number(search.get('desde') ?? 0)
    if ((order !== 'views' && order !== 'recent') || !Number.isInteger(offset) || offset < 0 || offset > 5000)
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })
    const page = await loadClipperVideos(slug, participantId, periodKey, order, offset)
    if (!page) return NextResponse.json({ error: 'Clipper indisponível' }, { status: 404 })
    return NextResponse.json(page, { headers: { 'Cache-Control': 'private, max-age=30' } })
  }
  const details = await loadClipperDetails(slug, participantId, periodKey)
  if (!details) return NextResponse.json({ error: 'Clipper indisponível' }, { status: 404 })
  return NextResponse.json(details, { headers: { 'Cache-Control': 'private, max-age=30' } })
}
