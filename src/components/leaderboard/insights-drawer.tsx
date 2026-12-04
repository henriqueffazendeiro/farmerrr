'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SettingsDrawer } from '@/components/dashboard/settings-drawer'
import { compactNumber, money } from '@/lib/format'
import { ALL_TIME } from '@/lib/period'
import type { CompetitionInsights } from '@/lib/leaderboards/insights'
import { InsightsChart } from './insights-chart'
import styles from './insights-drawer.module.css'


type Entry = { at: number; promise: Promise<CompetitionInsights> }
const entries = new Map<string, Entry>()

/** Mês a decorrer: os números mudam, por isso só se reutilizam 60 s. Meses fechados quase não mudam: 10 min. */
const currentMonth = () => new Date().toISOString().slice(0, 7)

/** Pede (ou reutiliza) as estatísticas. Chamado ao passar o rato pelos cartões, para abrir logo. */
export function loadInsights(slug: string, periodKey: string) {
  const key = `${slug}|${periodKey}`
  const cached = entries.get(key)
  const ttl = periodKey !== ALL_TIME && periodKey < currentMonth() ? 600_000 : 60_000
  if (cached && Date.now() - cached.at < ttl) return cached.promise
  const promise = fetch(`/api/leaderboards/${encodeURIComponent(slug)}/insights?periodo=${encodeURIComponent(periodKey)}`)
    .then(response => { if (!response.ok) throw new Error('Sem estatísticas'); return response.json() as Promise<CompetitionInsights> })
    .catch(error => { entries.delete(key); throw error })
  entries.set(key, { at: Date.now(), promise })
  return promise
}

const running = (values: number[]) => { let total = 0; return values.map(value => (total += value)) }

/** Aba de estatísticas da competição: abre ao clicar em qualquer um dos cartões do topo. */
export function InsightsDrawer({ slug, periodKey, onClose }: { slug: string; periodKey: string; onClose: () => void }) {
  // Começa no período aberto na página; o seletor do topo troca para qualquer mês desde o início da competição.
  const [period, setPeriod] = useState(periodKey)
  const [loaded, setLoaded] = useState<{ period: string; data: CompetitionInsights } | null>(null)
  const [periods, setPeriods] = useState<string[]>([])
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    loadInsights(slug, period).then(result => {
      if (!active) return
      setLoaded({ period, data: result })
      setPeriods(result.periods)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [slug, period, attempt])

  const data = loaded?.period === period ? loaded.data : null
  const isCurrent = period !== ALL_TIME && periods[0] === period
  // Meses do mais recente para o mais antigo ("De sempre" só existe nas competições antigas, sem meses).
  const months = periods.filter(key => key !== ALL_TIME)
  const index = months.indexOf(period)
  const older = index >= 0 ? months[index + 1] : undefined
  const newer = index > 0 ? months[index - 1] : period === ALL_TIME ? months[0] : undefined
  const choose = (key: string) => { setError(false); setPeriod(key) }

  // Depois de cada mês aparecer, pede já os vizinhos (os dois anteriores e o seguinte), para as setas abrirem logo.
  useEffect(() => {
    if (!loaded || loaded.period !== period) return
    const list = periods.filter(key => key !== ALL_TIME)
    const at = list.indexOf(period)
    if (at < 0) return
    for (const key of [list[at + 1], list[at + 2], list[at - 1]]) if (key) loadInsights(slug, key).catch(() => {})
  }, [loaded, period, periods, slug])

  const perDay = data?.unit === 'day'
  const points = data?.points ?? []
  // Custo por 1000 views: prémios do mês ÷ views × 1000 (em cêntimos, arredondado; nunca 0).
  const cpmOf = (views: number) => data?.prize && views > 0 ? Math.max(1, Math.round((data.prize.cents / views) * 1000)) : null
  const cpm = cpmOf(data?.totals.views ?? 0)
  const previousCpm = cpmOf(data?.previousViews ?? 0)
  const cpmChange = cpm != null && previousCpm != null ? (cpm - previousCpm) / previousCpm : null
  // Custo de cada dia com as views acumuladas até lá.
  const cpmAll = running(points.map(point => point.views)).map((views, i) => ({ label: points[i].label, value: cpmOf(views) ?? 0 })).filter(point => point.value > 0)
  // Os primeiros dias (poucas views, custo enorme) ficam de fora: o gráfico começa quando o custo já é até 3× o atual.
  const cpmStart = cpm != null ? cpmAll.findIndex(point => point.value <= cpm * 3) : 0
  const cpmSeries = cpmAll.slice(Math.max(0, cpmStart))
  const series = (field: 'views' | 'likes' | 'clips') => running(points.map(point => point[field])).map((value, i) => ({ label: points[i].label, value }))

  return <SettingsDrawer title="Estatísticas" closeLabel="Fechar estatísticas" onClose={onClose} fill>
    {/* Igual ao seletor de mês do "Absolute Cinema": setas e o mês por extenso. */}
    <div className={styles.periodRow}>
      <div className={styles.month}>
        <button type="button" className={styles.iconButton} aria-label="Mês anterior" disabled={!older} onClick={() => older && choose(older)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <h2 aria-live="polite">{period === ALL_TIME ? 'De sempre' : new Date(`${period}-15T12:00:00Z`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
        <button type="button" className={styles.iconButton} aria-label="Mês seguinte" disabled={!newer} onClick={() => newer && choose(newer)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
      <span>{period === ALL_TIME ? 'desde o primeiro clip' : !periods.length ? '' : isCurrent ? 'até hoje' : 'mês completo'}</span>
    </div>

    {error ? <div className={styles.empty} role="alert">Não foi possível carregar as estatísticas.<button type="button" onClick={() => { setError(false); setAttempt(value => value + 1) }}>Tentar novamente</button></div>
      : !data ? <p className={styles.empty} role="status">A carregar estatísticas…</p>
      : points.length === 0 ? <p className={styles.empty}>Ainda não há dados neste período.</p>
      : <div className={styles.charts}>
        {cpm != null && data.prize && <InsightsChart title="Custo por 1000 views" kind="area" data={cpmSeries} format={value => money(Math.round(value), data.prize?.currency)}
          value={cpm} change={cpmChange} invert />}
        <InsightsChart title="Views" kind="area" data={series('views')} format={compactNumber} value={data.totals.views} change={data.changes.views} />
        <InsightsChart title={perDay ? 'Clips por dia' : 'Clips por mês'} kind="bar" data={points.map(point => ({ label: point.label, value: point.clips }))} format={compactNumber}
          ghost={(data.upcoming ?? []).map(day => ({ label: day.label, value: day.clips }))} unit="clips" value={data.totals.clips} change={data.changes.clips} />
        <InsightsChart title="Likes" kind="area" data={series('likes')} format={compactNumber} value={data.totals.likes} change={data.changes.likes} />
      </div>}
  </SettingsDrawer>
}
