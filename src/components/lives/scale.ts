import { demoClipsForLive, type LiveClip } from './live-clips'

export const SCALE = [
  { min: 9.5, label: 'Lendária', bg: '#1DA1F2', fg: '#FFFFFF' },
  { min: 9, label: 'Épica', bg: '#186A3B', fg: '#FFFFFF' },
  { min: 8, label: 'Muito boa', bg: '#28B463', fg: '#111111' },
  { min: 7, label: 'Boa', bg: '#F4D03F', fg: '#111111' },
  { min: 6, label: 'Média', bg: '#F39C12', fg: '#111111' },
  { min: 4, label: 'Fraca', bg: '#E74C3C', fg: '#FFFFFF' },
  { min: 0, label: 'Péssima', bg: '#633974', fg: '#FFFFFF' },
] as const

export const scaleFor = (score: number) => SCALE.find(level => score >= level.min) ?? SCALE[SCALE.length - 1]
export const formatScore = (score: number) => score.toFixed(1).replace('.', ',')
// Criar um formatador é caro e a página usa-o centenas de vezes: fica um só.
const countFormat = new Intl.NumberFormat('pt-PT', { useGrouping: true })
export const formatCount = (count: number) => countFormat.format(count)
export const dayAt = (week: number, row: number) => week * 7 + row + 1
export const dateOf = (date: string) => new Date(`${date}T12:00:00`)

export type Live = {
  id?: string
  isLive?: boolean
  platform?: 'twitch' | 'youtube' | 'kick'
  date: string
  /** Início da primeira transmissão do dia (ISO): os clips publicados a partir daqui já podem ser desta live. */
  startedAt?: string
  title: string
  average: number
  count: number
  open: boolean
  /** Nota que este browser já deu a esta live (só lives reais). */
  myVote?: number
  thumbnail: string | null
  vod: string | null
  clips?: LiveClip[]
  /** Clips desta live: os que têm o #dia dela e os publicados até à live seguinte (ver liveDateFor). */
  clipCount?: number
  /** Desempenho dos clips desta live comparado com as outras lives do streamer (0 = pior, 1 = melhor). Ver withPerformance. */
  performance?: number
  /** Média de todos os votos do streamer: puxa para ela as lives com poucos votos. */
  prior?: number
}

/** Votos "fictícios" na média do streamer que cada live recebe: com poucos votos a nota fica perto da média; com muitos, valem os votos. */
const PRIOR_VOTES = 5
/** Peso dos votos na nota; o resto vem do desempenho dos clips face às outras lives do streamer. */
const VOTES_WEIGHT = 0.65

/** Uma live tem nota se tiver votos ou clips; só fica sem nota quando não tem nenhum dos dois. */
export const hasScore = (live: Pick<Live, 'count' | 'clipCount' | 'performance'>) => live.count > 0 || Boolean(live.clipCount && live.performance !== undefined)

/**
 * Nota mostrada (1–10). Sem votos nem clips não há nota (0).
 * - Só com clips: a parte dos votos fica na média do streamer (7 se ainda ninguém votou em nada), até chegar o primeiro voto.
 * - Votos: média bayesiana (os votos da live + PRIOR_VOTES votos na média do streamer), para 1 ou 2 votos não darem logo 10.
 * - Clips: o desempenho relativo (0–1) vira uma nota de 4 a 10. Como é uma posição entre as lives do próprio streamer,
 *   as notas espalham-se mesmo quando a comunidade dá 10 a tudo: só a melhor live do streamer pode chegar ao 10.
 */
export const scoreOf = (live: Pick<Live, 'average' | 'count' | 'clipCount' | 'performance' | 'prior'>) => {
  if (!hasScore(live)) return 0
  const prior = live.prior ?? 7
  const votes = (live.average * live.count + prior * PRIOR_VOTES) / (live.count + PRIOR_VOTES)
  const raw = live.performance === undefined ? votes : VOTES_WEIGHT * votes + (1 - VOTES_WEIGHT) * (4 + 6 * live.performance)
  return Math.min(10, Math.max(1, Math.round(raw * 10) / 10))
}

/** Posição de cada valor entre todos (0 = mais baixo, 1 = mais alto); empates ficam com a posição média. */
function percentiles(values: number[]) {
  if (values.length < 2) return values.map(() => 0.5)
  const sorted = [...values].sort((a, b) => a - b)
  return values.map(value => {
    const below = sorted.findIndex(other => other >= value)
    const equal = sorted.filter(other => other === value).length
    return (below + (equal - 1) / 2) / (values.length - 1)
  })
}

const median = (values: number[]) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Acrescenta a cada live o desempenho dos clips (comparado com as outras lives do streamer) e a média geral dos votos.
 * `clipsOf` devolve todos os clips associados à live (não só os mostrados).
 * Desempenho = 45% views totais + 25% nº de clips + 20% views medianas por clip + 10% interação (likes, comentários, partilhas por view).
 * Se nenhuma live tiver clips, o desempenho fica de fora e a nota vem só dos votos.
 */
export function withPerformance(lives: Live[], clipsOf: (live: Live) => LiveClip[]): Live[] {
  const votes = lives.reduce((sum, live) => sum + live.count, 0)
  const prior = votes ? lives.reduce((sum, live) => sum + live.average * live.count, 0) / votes : undefined
  const metrics = lives.map(live => {
    const clips = clipsOf(live)
    const views = clips.reduce((sum, clip) => sum + clip.views, 0)
    const actions = clips.reduce((sum, clip) => sum + clip.likes + clip.comments + (clip.shares ?? 0), 0)
    return { count: clips.length, views, median: median(clips.map(clip => clip.views)), engagement: views ? actions / views : 0 }
  })
  if (!metrics.some(metric => metric.count)) return lives.map(live => ({ ...live, prior, clipCount: 0 }))
  const views = percentiles(metrics.map(metric => metric.views)), count = percentiles(metrics.map(metric => metric.count))
  const typical = percentiles(metrics.map(metric => metric.median)), engagement = percentiles(metrics.map(metric => metric.engagement))
  return lives.map((live, index) => ({ ...live, prior, clipCount: metrics[index].count,
    performance: 0.45 * views[index] + 0.25 * count[index] + 0.2 * typical[index] + 0.1 * engagement[index] }))
}

// Fixture restricted to the existing demonstration page; these are not real ratings.
export function demoLives(): Live[] {
  const titles = ['A noite do apagão', 'Reagir aos vossos clips', 'Torneio de FIFA com a malta', 'Speedrun até às 4 da manhã',
    'Q&A sem filtros', 'Primeira vez em Elden Ring', 'Maratona de GTA RP', 'Dia de desafios da chat', 'Unboxing do setup novo',
    'Rage quit histórico', 'Live de análise dos clippers', 'Karaoke na stream', 'Just chatting com convidado', 'Viagem ao Minecraft hardcore',
    'Tentar ganhar 10 seguidas', 'A live mais caótica do mês', 'Jogos de terror às escuras', 'Especial 100k seguidores', 'Receitas com a chat',
    'Ranked até ao Diamante', 'Duo com o Miguel', 'Stream de domingo calmo', 'Resposta às polémicas', 'Noite de Among Us']
  const lives: Live[] = []
  for (let month = 7; month <= 9; month++) {
    for (let day = 1; day <= (month === 9 ? 17 : 31); day++) {
      const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      let seed = 2166136261
      for (const char of date) { seed ^= char.charCodeAt(0); seed = Math.imul(seed, 16777619) }
      const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
      if (random() < 0.16) continue
      let average = 8.3 + (random() + random() + random() - 1.5) * 1.3
      if (date === '2026-09-06') average = 6.2
      if (date === '2026-08-21') average = 4.8
      lives.push({ date, title: titles[Math.floor(random() * titles.length)],
        average: Math.round(Math.max(3.6, Math.min(9.9, average)) * 10) / 10,
        count: Math.floor(180 + random() * 1600), open: date >= '2026-08-28', thumbnail: null, vod: null,
        clips: demoClipsForLive(date) })
    }
  }
  return withPerformance(lives, live => live.clips ?? [])
}

export function withVote(live: Live, vote?: number): Live {
  return vote ? { ...live, average: Math.round((live.average * live.count + vote) / (live.count + 1) * 10) / 10, count: live.count + 1 } : live
}
