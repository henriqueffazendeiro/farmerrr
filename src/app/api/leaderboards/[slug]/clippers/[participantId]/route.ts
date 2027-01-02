import { NextResponse } from 'next/server'
import { loadClipperDetails, loadClipperVideos } from '@/lib/leaderboards/clipper-details'

// Rota GET (e não server action) para os pedidos correrem em paralelo
// e poderem ser feitos antecipadamente quando o rato passa por cima de um clipper.
/** Páginas públicas: cinco minutos na cache da Vercel (sem correr a função) e 30 s no browser. */
const reply = <T extends { shared: boolean }>({ shared, ...body }: T, fresh: boolean) => NextResponse.json(body, { headers: fresh ? { 'Cache-Control': 'private, no-store' } : {
  'Cache-Control': 'private, max-age=30', ...(shared ? { 'Vercel-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' } : {}) } })

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; participantId: string }> }) {
  const { slug, participantId } = await params
  const search = new URL(request.url).searchParams
  const periodKey = search.get('periodo') ?? ''
  // ?gestao=1: quem gere os clips tem de ver logo o que mudou, por isso a resposta nunca fica em cache. Os dados são os mesmos.
  const fresh = search.has('gestao')
  // Com ?ordem= e ?desde=: só a página seguinte de clips (60 de cada vez), na ordem pedida.
  const order = search.get('ordem')
  if (order !== null) {
    const offset = Number(search.get('desde') ?? 0)
    if ((order !== 'views' && order !== 'recent') || !Number.isInteger(offset) || offset < 0 || offset > 5000)
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })
    const page = await loadClipperVideos(slug, participantId, periodKey, order, offset)
    if (!page) return NextResponse.json({ error: 'Clipper indisponível' }, { status: 404 })
    return reply(page, fresh)
  }
  const details = await loadClipperDetails(slug, participantId, periodKey)
  if (!details) return NextResponse.json({ error: 'Clipper indisponível' }, { status: 404 })
  return reply(details, fresh)
}
