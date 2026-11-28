'use client'

import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import styles from './insights-drawer.module.css'

type Point = { label: string; value: number }

const HEIGHT = 140
const PAD = { top: 8, bottom: 6, left: 0 }

/** Máximo "redondo" para o topo do gráfico (1, 2, 4, 5 × 10ⁿ). */
function niceMax(value: number) {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return ([1, 2, 4, 5, 10].find(step => step * power >= value) ?? 10) * power
}

/** Curva suave que nunca passa acima/abaixo dos pontos (monótona, Fritsch–Carlson). */
function smoothPath(points: [number, number][]) {
  const n = points.length
  if (n === 0) return ''
  if (n < 3) return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')
  const dx = points.slice(1).map(([x], i) => x - points[i][0])
  const slope = points.slice(1).map(([, y], i) => (y - points[i][1]) / dx[i])
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0]
    if (i === n - 1) return slope[n - 2]
    return slope[i - 1] * slope[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i])
  })
  let path = `M${points[0][0]} ${points[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const third = dx[i] / 3
    path += ` C${x0 + third} ${y0 + tangent[i] * third} ${x1 - third} ${y1 - tangent[i + 1] * third} ${x1} ${y1}`
  }
  return path
}

/**
 * Cartão com gráfico, ao estilo dos painéis do Stripe: título, número grande e uma linha (ou barras) limpa.
 * Ao passar o rato (ou o dedo), o número de cima passa a ser o do dia apontado.
 */
export function InsightsChart({ title, data, kind, format, unit = '', value, change, invert = false, cap }: {
  title: string
  data: Point[]
  kind: 'area' | 'bar'
  format: (value: number) => string
  /** Ex.: "views". */
  unit?: string
  /** Valor atual (o total até agora), mostrado quando não se aponta para nenhum dia. */
  value: number
  /** Variação face ao mês anterior (0,5 = +50%), no canto superior direito. */
  change?: number | null
  /** Descer é bom (ex.: custo): a percentagem fica verde quando desce. */
  invert?: boolean
  /** Teto da escala: valores acima ficam encostados ao topo (o número de cima mostra sempre o valor real). */
  cap?: number
}) {
  const id = useId().replace(/:/g, '')
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    setWidth(Math.floor(element.getBoundingClientRect().width))
    return () => observer.disconnect()
  }, [])

  const n = data.length
  const max = niceMax(Math.min(cap ?? Infinity, Math.max(0, ...data.map(point => point.value))))
  // Valores à direita, como no Stripe: 0, metade e o topo, com traços finos a atravessar o gráfico.
  const ticks = [max, max / 2, 0]
  const right = Math.max(...ticks.map(tick => format(tick).length)) * 6.4 + 14
  const innerWidth = Math.max(0, width - PAD.left - right)
  const innerHeight = HEIGHT - PAD.top - PAD.bottom
  const band = n > 0 ? innerWidth / n : 0
  const x = (i: number) => kind === 'bar' ? PAD.left + band * (i + .5) : PAD.left + (n > 1 ? (innerWidth * i) / (n - 1) : innerWidth / 2)
  const y = (v: number) => PAD.top + innerHeight * (1 - Math.min(v, max) / max)
  const base = PAD.top + innerHeight

  const line = smoothPath(data.map((point, i) => [x(i), y(point.value)]))
  const area = n > 0 ? `${line} L${x(n - 1)} ${base} L${x(0)} ${base} Z` : ''

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    if (n === 0) return
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left - PAD.left
    const index = kind === 'bar' ? Math.floor(left / band) : Math.round(n > 1 ? (left / innerWidth) * (n - 1) : 0)
    setHover(Math.min(n - 1, Math.max(0, index)))
  }

  const active = hover != null ? data[hover] : null
  const barWidth = Math.min(14, Math.max(2, band * .62))

  return <figure className={styles.chartCard}>
    <figcaption className={styles.chartHeader}>
      <span className={styles.chartTitle}>{title}</span>
      {change != null && <span className={styles.change} data-down={invert ? change > 0 : change < 0} title="Comparado com o mesmo dia do mês anterior">
        {change >= 0 ? '+' : ''}{Math.round(change * 100)}%
      </span>}
      <strong aria-live="polite">{format(active ? active.value : value)}{unit && <small> {unit}</small>}</strong>
      <span className={styles.chartCaption}>{active ? (kind === 'area' ? `até ${active.label}` : active.label) : ' '}</span>
    </figcaption>
    <div ref={box} className={styles.chartBox}>
      {width > 0 && <svg width={width} height={HEIGHT} role="img" aria-label={`${title}: ${data.map(point => `${point.label} ${format(point.value)}`).join(', ')}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--color-accent)" stopOpacity=".14" />
            <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map(tick => <g key={tick}>
          <line x1={PAD.left} x2={PAD.left + innerWidth} y1={y(tick)} y2={y(tick)} className={tick === 0 ? styles.baseline : styles.grid} />
          <text x={width} y={y(tick)} dy="0.32em" textAnchor="end" className={styles.tick}>{format(tick)}</text>
        </g>)}

        {kind === 'area' ? <>
          <path d={area} fill={`url(#${id}-fill)`} />
          <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        </> : data.map((point, i) => {
          if (point.value <= 0) return null
          const top = y(point.value)
          const radius = Math.min(2, barWidth / 2, base - top)
          const left = x(i) - barWidth / 2
          return <path key={i} fill="var(--color-accent)" opacity={hover == null || hover === i ? 1 : .35}
            d={`M${left} ${base} V${top + radius} Q${left} ${top} ${left + radius} ${top} H${left + barWidth - radius} Q${left + barWidth} ${top} ${left + barWidth} ${top + radius} V${base} Z`} />
        })}

        {active && hover != null && kind === 'area' && <>
          <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={base} className={styles.crosshair} />
          <circle cx={x(hover)} cy={y(active.value)} r="4" fill="var(--color-accent)" stroke="var(--color-canvas)" strokeWidth="2" />
        </>}
      </svg>}
    </div>
    {n > 0 && <div className={styles.chartAxis} style={{ paddingRight: right }} aria-hidden="true"><span>{data[0].label}</span><span>{data[n - 1].label}</span></div>}
  </figure>
}
