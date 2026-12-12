import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import type { CSSProperties } from 'react'
import { Laurel } from '@/components/leaderboard/laurel'
import ranking from '@/components/leaderboard/ranking.module.css'

export const metadata: Metadata = { title: 'Bancada da coroa', robots: { index: false, follow: false } }

// A imagem de referência (public/imagemaseguir.png, 797×688) e os recortes dela que interessam.
const REF = { src: '/imagemaseguir.png', width: 797, height: 688 }
function RefCrop({ x, y, w, h, scale }: { x: number, y: number, w: number, h: number, scale: number }) {
  return <div style={{
    width: w * scale, height: h * scale, borderRadius: 8, backgroundImage: `url(${REF.src})`,
    backgroundSize: `${REF.width * scale}px ${REF.height * scale}px`, backgroundPosition: `${-x * scale}px ${-y * scale}px`,
  }} />
}

const card: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 16, padding: 24, borderRadius: 12, background: '#16161a', border: '1px solid #26262b' }
const label: CSSProperties = { color: '#8a8a94', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em' }

/**
 * Só em desenvolvimento: bancada para desenhar a coroa de louros (src/components/leaderboard/laurel.tsx).
 * Mostra a coroa em grande, na tabela e no pódio, ao lado dos recortes da imagem de referência.
 */
export default function LaurelWorkbenchPage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <main style={{ minHeight: '100dvh', padding: 32, background: '#0b0b0d', color: '#ededf0', display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(600px, 1fr))', alignContent: 'start' }}>
    <section style={card}>
      <span style={label}>Referência</span>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <RefCrop x={270} y={200} w={130} h={100} scale={3} />
        <RefCrop x={250} y={440} w={110} h={170} scale={2} />
      </div>
    </section>

    <section style={card}>
      <span style={label}>Em grande</span>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        {[{ color: '#ecb000', edge: '#fff1c9', name: '1.º' }, { color: '#b0b0ba', edge: '#52525b', name: '2.º' }, { color: '#45454d', edge: '#52525b', name: 'Pódio apagado' }].map(t => <div key={t.name} style={{ display: 'grid', justifyItems: 'center', gap: 8 }}>
          <div style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 220, height: 200, color: t.color, '--laurel-edge': t.edge } as CSSProperties}>
            <Laurel className="absolute inset-0 size-full" />
            <span style={{ position: 'relative', fontSize: 72, fontWeight: 850, color: '#fff' }}>1</span>
          </div>
          <span style={label}>{t.name}</span>
        </div>)}
      </div>
    </section>

    <section style={card}>
      <span style={label}>Na tabela</span>
      <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', alignItems: 'center', rowGap: 24 }}>
        {[1, 2, 3, 4].map(position => <span key={position} className={`${ranking.position} ${position <= 3 ? ranking[`rank${position}`] : ''}`}>
          {position <= 3 && <Laurel className={ranking.positionWreath} />}<span className={ranking.positionNumber}>{position}</span>
        </span>)}
        {/* O mesmo, ampliado 2,5× para ver o detalhe. */}
        <div style={{ display: 'flex', gap: 40, zoom: 2.5 }}>
          {[1, 2, 3].map(position => <span key={position} className={`${ranking.position} ${ranking[`rank${position}`]}`}>
            <Laurel className={ranking.positionWreath} /><span className={ranking.positionNumber}>{position}</span>
          </span>)}
        </div>
      </div>
    </section>

    <section style={card}>
      <span style={label}>No pódio</span>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
        {[2, 1, 3].map(place => <div key={place} className={ranking[`podiumPlace${place}`]} style={{ flex: 1, maxWidth: 170 }}>
          <span className={ranking.podiumBlock} style={{ marginTop: 0, background: 'linear-gradient(180deg, #2a2a30, #141417)', borderRadius: 4 }}>
            <Laurel className={ranking.podiumWreath} />
            <span className={ranking.podiumNumber}>{place}</span>
          </span>
        </div>)}
      </div>
    </section>
  </main>
}
