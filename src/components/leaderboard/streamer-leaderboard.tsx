'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useOptimistic, useRef, useState, useTransition, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { LivesView } from '@/components/lives/LivesView'
import type { Live } from '@/components/lives/scale'
import type { LiveClip } from '@/components/lives/live-clips'
import { BadgeCheck, BookOpen, Clock, House, Gift, Info, LogOut, Settings, UserRound, Users, Wallet, type LucideIcon } from 'lucide-react'
import { TikTokFollow, TikTokHeart, TikTokPlay, TikTokShare } from './tiktok-stat-icons'
import { SANDBOX_SLUG } from '@/lib/leaderboards/demo'
import type { DuePrize } from '@/lib/prizes/model'
import { PrizeDeliveryDrawer, PrizeDueBanner } from '@/components/prizes/prize-due'
import { PrizeHowItWorks } from '@/components/prizes/prize-how'
import hero from '@/components/marketing/hero.module.css'
import { automaticAllowed, feeFreePeriod, feePercent, placeShare } from '@/lib/prizes/fees'
import type { Creator, Leaderboard, Reward } from '@/lib/db/types'
import type { ClipperRow } from '@/lib/db/board'
import { ALL_TIME, currentPeriodKey, periodLabel, startPeriodKey, WEEK_PERIOD } from '@/lib/period'
import { compactNumber, fullNumber, money } from '@/lib/format'
import { AutoRefresh } from './auto-refresh'
import { AnimatedNumber } from './animated-number'
import { PrizeAmount } from './prize-amount'
import { BlurredStat } from './blurred-stat'
import { Laurel } from './laurel'
import styles from './streamer-leaderboard.module.css'
import summary from './competition-summary.module.css'
import ranking from './ranking.module.css'
import { ClipperDialog } from './clipper-dialog'
import { BanClipperDialog } from './ban-clipper-dialog'
import { SettingsDrawer } from '@/components/dashboard/settings-drawer'
import type { JoinFormProps } from './join-form'
import { ExcludeClipDialog, type ClipTarget } from './exclude-clip-dialog'
import { disintegratePlayer } from './disintegrate'
import { captureClipCards } from './clip-grid-transition'
import { forgetClipperDetails, loadClipperDetails } from './clipper-details-cache'
import { InsightsDrawer, loadInsights } from './insights-drawer'
import { DEMO_BLOCKED, DemoSandbox, type DemoEdits } from './demo-sandbox'
import { Toast } from '@/components/ui/toast'
import { HoloBadge } from '@/components/marketing/holo-badge'
import { haptic } from '@/lib/haptic'
import { RulesPage, type JoinPreviewState } from './rules-page'
import { streamerSignOutAction } from '@/lib/auth/actions'
import { clipperSignOutAction } from '@/lib/clippers/actions'

type Dataset = { clippers: ClipperRow[]; totals: Props['totals'] }

type Props = {
  leaderboard: Leaderboard
  /** Dados de todos os períodos, para trocar de separador sem ir ao servidor. */
  datasets?: Record<string, Dataset>
  join?: Omit<JoinFormProps, 'erro' | 'panel'>
  creator: Creator | null
  clippers: ClipperRow[]
  totals: { total_views: number; total_clips: number; active_clippers: number; total_likes: number; avg_views: number }
  rewards: Reward[]
  periods: string[]
  periodKey: string
  demo: boolean
  isLive?: boolean
  /** Plataforma onde o streamer faz lives (ícone ao lado do estado). */
  platform?: 'twitch' | 'youtube' | 'kick'
  isOwner?: boolean
  /** Pode eliminar clips da competição: o dono e o administrador do site. */
  canModerate?: boolean
  settingsContent?: ReactNode
  lives?: Live[]
  /** Clips reais dos clippers, para o mural por baixo do Absolute Cinema. */
  clips?: LiveClip[]
  /** Sem a taxa do farmerrr (o streamer é membro, ou o mês é grátis): muda o valor que cada lugar recebe pelo site. */
  member?: boolean
  /** Só para o dono: prémios do mês que acabou, por entregar. Ocupa o lugar do contador até serem pagos. */
  prizeDue?: DuePrize | null
  /** Prémios do período a decorrer: aparecem no lugar do contador assim que ele chega a zero. */
  prizeNext?: DuePrize | null
  /** Fim da corrida atual (fim do mês nas competições mensais). */
  clockTarget?: string | null
  /** A competição ainda não começou: o contador conta até ao início. */
  notStarted?: boolean
  /** Clipper que já participa nesta competição: as definições dele (no lugar do "Participar"). */
  clipperSettings?: ReactNode
  /** Abre as definições logo ao carregar (ex.: um aviso do levantamento para o clipper ler). */
  settingsOpen?: boolean
  /** Página de demonstração aberta a todos: cada visitante é o "streamer", mas as alterações ficam só no ecrã. */
  sandbox?: boolean
  /** Clips para os exemplos do # no "Como funciona", em vez dos da página (streamer-demo: os clips dela não são reais). */
  manualClips?: LiveClip[]
  /** Sessão iniciada: só assim aparecem os ícones do cabeçalho e a barra de baixo do telemóvel. */
  signedIn?: boolean
  /** Símbolo de verificado à frente do nome: membros (e a página de demonstração). */
  verified?: boolean
  /** O clipper com sessão nesta competição (para a página Ganhos mostrar o lugar dele). */
  clipperParticipantId?: string
  /** Dentro da janela de exemplo da página inicial (?embed=1): sem a barra de baixo do telemóvel. */
  embedded?: boolean
  /** Painel "Pagos" do streamer (prémios já pagos ou entregues). */
  paidContent?: ReactNode
  /** Painel "Ganhos" do clipper. */
  earningsContent?: ReactNode
  /** Clipper: o botão "Levantar", dentro do cartão do mês na página Prémios. */
  withdrawContent?: ReactNode
  /** Abre os Ganhos logo ao carregar (ex.: depois de levantar). */
  earningsOpen?: boolean
}

function Portrait({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  return <span className={`${styles.portrait} ${className}`}>
    {src && !failed ?
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={name} onError={() => setFailed(true)} /> :
      <span>{name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</span>}
  </span>
}

function PlatformIcon({ platform }: { platform: 'twitch' | 'youtube' | 'kick' }) {
  if (platform === 'twitch') return <svg role="img" aria-label="Twitch" className={styles.platformIcon} viewBox="0 0 24 24">
    <path fill="#9146ff" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
  </svg>
  if (platform === 'kick') return <svg role="img" aria-label="Kick" className={styles.platformIcon} viewBox="0 0 24 24">
    <path fill="#53fc18" d="M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z" />
  </svg>
  return <svg role="img" aria-label="YouTube" className={styles.platformYoutube} viewBox="0 3.545 24 16.91">
      <path fill="#fc0034" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z" />
      <path fill="#fff" d="M9.545 15.568V8.432L15.818 12z" />
    </svg>
}

function PodiumSurface({ place }: { place: number }) {
  const id = useId().replace(/:/g, '')
  const gold = place === 1
  // The rear corners project towards one vanishing point above the centre podium.
  const depth = gold ? 24 : place === 2 ? 32 : 36
  const left = gold ? 19 : place === 2 ? 56 : -19
  const right = gold ? 151 : place === 2 ? 189 : 114
  const outline = `M0 ${depth} L${left} 0 H${right} L170 ${depth} Z`
  return <svg className={ranking.podiumSurface} viewBox="0 0 170 190" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-face`} x2="0" y2="1">
        <stop stopColor={gold ? '#35332a' : '#29292e'} />
        <stop offset="1" stopColor="#09090b" />
      </linearGradient>
      <linearGradient id={`${id}-top`} x2="0" y2="1">
        <stop stopColor={gold ? '#49432b' : '#34343a'} />
        <stop offset="1" stopColor={gold ? '#2f2d25' : '#242428'} />
      </linearGradient>
      <linearGradient id={`${id}-edge`} x2="0" y2="1">
        <stop stopColor={gold ? '#ffe783' : '#666670'} stopOpacity={gold ? 1 : .5} />
        <stop offset=".75" stopColor={gold ? '#ffe783' : '#666670'} stopOpacity="0" />
      </linearGradient>
      <filter id={`${id}-glow`} x="-50%" y="-100%" width="200%" height="300%">
        <feGaussianBlur stdDeviation="3" />
      </filter>
    </defs>
    <path d={`M0 ${depth} H170 V190 H0 Z`} fill={`url(#${id}-face)`} />
    <path d={outline} fill={`url(#${id}-top)`} />
    {gold && <g fill="none" stroke="#ffdf63" strokeWidth="3" filter={`url(#${id}-glow)`} opacity=".85">
      <path d={outline} />
      <path d={`M0 ${depth} V190 M170 ${depth} V190`} stroke={`url(#${id}-edge)`} />
    </g>}
    <path d={outline} fill="none" stroke={gold ? '#ffe783' : '#64646e'} strokeWidth={gold ? 1.15 : .65} vectorEffect="non-scaling-stroke" />
    <path d={`M0 ${depth} V190 M170 ${depth} V190`} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={gold ? 1.2 : .7} vectorEffect="non-scaling-stroke" />
  </svg>
}

/**
 * Anima as linhas quando a ordem muda (técnica FLIP): cada linha começa na posição
 * antiga e desliza até à nova. Quem sobe passa por cima de quem desce.
 */
function useRankingFlip(order: string) {
  const body = useRef<HTMLTableSectionElement>(null)
  // Guarda a POSIÇÃO NA LISTA (índice) de cada clipper, não píxeis: assim só anima
  // quem realmente trocou de lugar, e nunca por causa de mudanças de layout ao carregar.
  const previous = useRef<Map<string, number> | null>(null)
  useLayoutEffect(() => {
    const element = body.current
    if (!element) return
    const rows = [...element.querySelectorAll<HTMLTableRowElement>('tr[data-id]')]
    const before = previous.current
    previous.current = new Map(rows.map((row, index) => [row.dataset.id!, index]))
    if (!before || document.visibilityState !== 'visible' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const tops = rows.map(row => row.offsetTop)
    rows.forEach((row, index) => {
      const oldIndex = before.get(row.dataset.id!)
      // Novo na lista, ou ficou no mesmo lugar: sem animação.
      if (oldIndex === undefined || oldIndex === index || oldIndex >= rows.length) return
      const delta = tops[oldIndex] - tops[index]
      row.getAnimations().forEach(animation => animation.cancel())
      row.dataset.moving = oldIndex > index ? 'up' : 'down'
      const slide = row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }],
        { duration: 620, easing: 'cubic-bezier(.22, 1, .36, 1)' })
      const done = () => { delete row.dataset.moving }
      slide.onfinish = done
      slide.oncancel = done
    })
  }, [order])
  return body
}

/**
 * A tabela de classificação em miniatura, para o "Sobe na classificação" do Como funciona: o top 5 verdadeiro do mês
 * e uma linha "Tu" que vai ganhando views (`step` 0..5) e passa por cima de cada um, com a mesma animação da tabela.
 */
function ClimbTable({ top, step }: { top: ClipperRow[]; step: number }) {
  const views = top.map(row => row.totalViews)
  // Abaixo do último, depois entre cada par, por fim acima do 1.º.
  const last = views[views.length - 1] ?? 1000
  const stops = [Math.round(last * .6), ...views.slice(0, -1).reverse().map((value, index, list) => Math.round((value + (index === 0 ? last : list[index - 1])) / 2)), Math.round((views[0] ?? 1000) * 1.2)]
  const youViews = stops[Math.min(step, stops.length - 1)]
  const rows = [...top.map(row => ({ id: row.participantId, name: row.displayName, avatar: row.avatarUrl, views: row.totalViews, you: false })),
    { id: 'tu', name: 'Tu', avatar: null, views: youViews, you: true }].sort((a, b) => b.views - a.views)
  const body = useRankingFlip(rows.map(row => row.id).join(','))
  return <div className={ranking.climbTable} inert>
    <table className={ranking.table}>
      <thead><tr><th scope="col">Rank</th><th scope="col">Clipper</th><th scope="col" aria-sort="descending">Views no mês</th></tr></thead>
      <tbody ref={body}>{rows.map((row, i) => {
        const position = i + 1
        return <tr key={row.id} data-id={row.id}>
          <td><span className={`${ranking.position} ${position <= 3 ? ranking[`rank${position}`] : ''}`}>{position <= 3 && <Laurel className={ranking.positionWreath} />}<span className={ranking.positionNumber}>{position}</span></span></td>
          <td><span className={ranking.clipperCell}><Portrait src={row.avatar} name={row.name} /><strong>{row.name}</strong></span></td>
          <td className={ranking.viewsCell}>{compactNumber(row.views)}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

function CompetitionClock({ target, label, onEnd }: { target: string; label?: string; onEnd?: () => void }) {
  const [remaining, setRemaining] = useState<number | null>(null)
  const router = useRouter()
  const wasRunning = useRef(false)
  useEffect(() => {
    const update = () => setRemaining(Math.max(0, new Date(target).getTime() - Date.now()))
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [target])
  // Chegou a zero com a página aberta: pede ao servidor o estado novo (o "Entregar prémios" e o contador do mês seguinte).
  useEffect(() => {
    if (remaining === null) return
    if (remaining > 0) { wasRunning.current = true; return }
    if (!wasRunning.current) return
    wasRunning.current = false
    onEnd?.()
    const timer = setTimeout(() => router.refresh(), 800)
    return () => clearTimeout(timer)
  }, [remaining, router, onEnd])
  const seconds = Math.floor((remaining ?? 0) / 1000)
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
  return <div className={summary.countdown}>
    {label && <p className={summary.timerLabel}>{label}</p>}
    {/* Em zero fica 00:00 por instantes, até chegar o contador seguinte (ou o "Entregar prémios"). */}
    <div className={summary.clock}>
      {['dias', 'horas', 'min', 'seg'].map((unit, i) => <div key={unit} className={summary.clockUnit}>
        {i > 0 && <span className={summary.clockSeparator} aria-hidden>:</span>}
        <strong>{remaining === null ? '--' : String(values[i]).padStart(2, '0')}</strong><span>{unit}</span>
      </div>)}
    </div>
  </div>
}

export function StreamerLeaderboard({ leaderboard: serverLb, datasets, creator, clippers: serverClippers, totals: serverTotals, rewards: serverRewards, periods, periodKey: serverPeriodKey, demo, isLive, platform = 'youtube', isOwner = false, canModerate = false, member = false, settingsContent, lives = [], clips = [], prizeDue, prizeNext, clockTarget, notStarted = false, clipperSettings, settingsOpen: openSettingsFirst = false, sandbox = false, manualClips, paidContent, earningsContent, withdrawContent, earningsOpen: openEarningsFirst = false, embedded: embeddedFromUrl = false, signedIn = false, clipperParticipantId, verified = false }: Props) {
  // ?embed=1 só vem na primeira visita; ao trocar de separador sai do endereço, por isso confirma-se também se está dentro de uma janela (iframe).
  const [embedded, setEmbedded] = useState(embeddedFromUrl)
  useLayoutEffect(() => { if (window.self !== window.top) setEmbedded(true) }, [])
  // Demonstração: o que o visitante mudou (nome, foto, prémios) e quem baniu. Só vive nesta página, até sair ou atualizar.
  const [demoEdits, setDemoEdits] = useState<DemoEdits>({})
  const [demoBanned, setDemoBanned] = useState<Set<string>>(() => new Set())
  const lb = sandbox ? { ...serverLb, name: demoEdits.name ?? serverLb.name, blur_rewards: demoEdits.blurRewards ?? serverLb.blur_rewards } : serverLb
  const rewards = sandbox && demoEdits.rewards ? demoEdits.rewards : serverRewards
  const avatar = sandbox && demoEdits.avatar ? demoEdits.avatar : creator?.avatar_url ?? lb.cover_url
  const router = useRouter()
  // O contador que chegou a zero (quando o servidor manda o do mês seguinte, deixa de contar como terminado).
  // clockTarget null: sem contador (competição de data fixa que já acabou).
  // Só em desenvolvimento: ?simularFim põe o contador a acabar daqui a 5 s, para ver o quadrado de pagamento.
  const [simulatedEnd] = useState(() => process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('simularFim') ? new Date(Date.now() + 5000).toISOString() : null)
  const clockFor = simulatedEnd ?? (clockTarget !== undefined ? clockTarget : lb.ends_at)
  const [endedClock, setEndedClock] = useState<string | null>(null)
  const endClock = useCallback(() => setEndedClock(clockFor), [clockFor])
  const simulatedPrize: DuePrize | null = simulatedEnd ? {
    periodKey: serverPeriodKey, periodName: periodLabel(serverPeriodKey),
    winners: rewards.filter(r => r.amount_cents).flatMap(r => {
      const row = serverClippers[r.position - 1]
      return row ? [{ position: r.position, amountCents: r.amount_cents!, name: row.displayName, username: row.username, avatarUrl: row.avatarUrl }] : []
    }),
    amountCents: 0,
  } : null
  if (simulatedPrize) simulatedPrize.amountCents = simulatedPrize.winners.reduce((sum, w) => sum + w.amountCents, 0)
  const nextPrize = simulatedEnd ? prizeNext ?? simulatedPrize : prizeNext
  const shownPrize = prizeDue ?? (endedClock != null && endedClock === clockFor ? nextPrize : null)
  // De volta com um aviso para as definições: abre a página das Definições; o endereço deixa de ter o ?premios.
  useEffect(() => {
    if (!openSettingsFirst) return
    const url = new URL(window.location.href)
    url.searchParams.delete('premios')
    url.searchParams.set('pagina', isOwner ? 'definicoes' : 'conta')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }, [openSettingsFirst, isOwner])
  // De volta de uma ação nos prémios: abre a página Ganhos (com o aviso); o endereço deixa de ter o ?premios.
  useEffect(() => {
    if (!openEarningsFirst) return
    const url = new URL(window.location.href)
    url.searchParams.delete('premios')
    url.searchParams.set('pagina', 'premios')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }, [openEarningsFirst])
  const [insightsOpen, setInsightsOpen] = useState(false)
  const [selectedClipper, setSelectedClipper] = useState<ClipperRow | null>(null)
  const [banTarget, setBanTarget] = useState<ClipperRow | null>(null)
  const [clipTarget, setClipTarget] = useState<ClipTarget | null>(null)
  // Saem logo do ecrã; os totais chegam com o router.refresh().
  const [removedClips, setRemovedClips] = useState<ReadonlySet<string>>(() => new Set())
  const [clipsVersion, setClipsVersion] = useState(0)
  const moderate = canModerate && (!demo || sandbox)
  const clipRemoved = (id: string) => {
    setRemovedClips(current => new Set(current).add(id))
    if (sandbox) return
    forgetClipperDetails()
    setClipsVersion(value => value + 1)
    router.refresh()
  }
  // O clip desfaz-se em partículas; quase no fim, sai das listas e surge o seguinte.
  const dissolveClip = (clip: ClipTarget) => {
    setClipTarget(null)
    let swapped = false
    const swap = () => {
      if (swapped) return
      swapped = true
      const animateCards = captureClipCards(clip.id)
      flushSync(() => clipRemoved(clip.id))
      animateCards()
    }
    void disintegratePlayer(clip.thumbnail, swap).catch(() => {}).finally(swap)
  }
  const isActive = lb.status === 'active'
  const name = lb.name
  const liveStatus = isLive ?? (demo ? false : undefined)
  const currentPeriod = periods[0]
  // O período é lido do URL no cliente. Como todos os períodos vêm
  // carregados do servidor, trocar de separador é instantâneo (sem pedidos à rede).
  const searchParams = useSearchParams()
  // Manual e Prémios são páginas (o corpo muda, o cabeçalho fica): ?pagina=manual|premios (o antigo ?pagina=regras também abre o Manual),
  // sem sair da página nem voltar ao servidor.
  const moneyContent = isOwner ? paidContent : clipperSettings != null ? earningsContent : undefined
  // Prémios, para o dono e para os clippers (os links antigos ?pagina=pagos|ganhos continuam a abrir).
  const moneyPage = 'premios'
  const pageParam = searchParams.get('pagina')
  const isMoneyPage = pageParam === moneyPage || pageParam === 'pagos' || pageParam === 'ganhos'
  // Definições (streamer) e Conta (clipper) também são páginas: ?pagina=definicoes|conta.
  const settingsPage = isOwner ? 'definicoes' : 'conta'
  const hasSettings = isOwner ? settingsContent != null || sandbox : clipperSettings != null
  const view: 'home' | 'rules' | 'money' | 'settings' = pageParam === 'manual' || pageParam === 'regras' ? 'rules'
    : (pageParam === settingsPage || (openSettingsFirst && pageParam == null)) && hasSettings ? 'settings'
    : (isMoneyPage || (openEarningsFirst && pageParam == null && !isOwner)) && moneyContent != null ? 'money' : 'home'
  // Ao voltar ao início vindo de outra página (ex.: do Manual pela casa), o conteúdo entra com a mesma animação do Manual.
  // Ao abrir a página pela primeira vez, não.
  const [homeEnter, setHomeEnter] = useState(false)
  const showView = (next: 'home' | 'rules' | 'money' | 'settings') => {
    if (next === 'home' && view !== 'home') setHomeEnter(true)
    const url = new URL(window.location.href)
    if (next === 'rules') url.searchParams.set('pagina', 'manual')
    else if (next === 'money') url.searchParams.set('pagina', moneyPage)
    else if (next === 'settings') url.searchParams.set('pagina', settingsPage)
    else url.searchParams.delete('pagina')
    if (url.href !== window.location.href) window.history.pushState(null, '', url.pathname + url.search)
    // Vibração subtil ao mudar de página (toque, arrastar para os lados ou pela barra de baixo).
    if (next !== view) haptic()
    window.scrollTo({ top: 0, behavior: next === view ? 'smooth' : 'instant' })
  }
  // Prémios por entregar (período fechado no servidor): ao entrar, abre logo a página Prémios, onde estão os botões.
  const prizeRequired = isOwner && prizeDue != null && !prizeDue.processing && !sandbox
  useEffect(() => {
    if (prizeRequired && view === 'home') showView('money')
  // Só ao entrar na página.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const urlPeriod = searchParams.get('periodo')
  const wantedPeriod = urlPeriod && (urlPeriod === WEEK_PERIOD || periods.includes(urlPeriod)) ? urlPeriod : currentPeriod
  const dataset = datasets?.[wantedPeriod]
  const periodKey = dataset ? wantedPeriod : serverPeriodKey
  const clippers = (dataset?.clippers ?? serverClippers).filter(row => !demoBanned.has(row.participantId))
  const totals = dataset?.totals ?? serverTotals
  const isHistory = periodKey === ALL_TIME && periods.length > 1
  const isWeek = periodKey === WEEK_PERIOD
  // Os prémios são do mês (ou da competição, se não for mensal): em "Esta semana" e "De sempre" não aparecem.
  // Antes de a competição começar também não: só há prémios a partir do mês do início.
  const prizePeriod = !isWeek && !isHistory && !notStarted
  const startMonth = periodLabel(startPeriodKey(lb))
  // Antes do início, o pódio e a tabela aparecem desfocados em todos os separadores; os cartões de cima não.
  const blurStats = notStarted
  // As estatísticas são só por mês: nos separadores "Esta semana" e "De sempre" abrem no mês atual.
  const insightsPeriod = isWeek || periodKey === ALL_TIME ? currentPeriod : periodKey
  const activeTab = isWeek ? 'week' : isHistory ? 'history' : 'views'
  const [isPending, startTransition] = useTransition()
  const [shownTab, setShownTab] = useOptimistic(activeTab)
  // Desempate fixo (nome, depois id): com views iguais a ordem nunca muda sozinha entre atualizações.
  const tieBreak = (a: ClipperRow, b: ClipperRow) => a.displayName.localeCompare(b.displayName, 'pt') || a.participantId.localeCompare(b.participantId)
  // Desfocado, a ordem é alfabética: por views, dava para perceber os lugares.
  const rows = [...clippers].sort((a, b) => blurStats ? tieBreak(a, b) : b.totalViews - a.totalViews || tieBreak(a, b))
  const podium = rows.slice(0, 3)
  const tableBody = useRankingFlip(`${periodKey}|${rows.map(row => row.participantId).join(',')}`)
  const rewardPool = rewards.filter(r => r.amount_cents != null).reduce((sum, r) => sum + (r.amount_cents ?? 0), 0)
  // Quantias ocultas chegam sem valor (amount_hidden): o total também fica por revelar.
  const hiddenPool = rewards.some(r => r.amount_hidden)
  // "Prémio: X € · Recebes pelo menos Y €": Y é o que o clipper recebe pelo site (taxa e custos do Stripe descontados);
  // na entrega direta recebe o prémio inteiro. A percentagem vem do prémio total do mês.
  const cashPrizes = rewards.flatMap(r => r.amount_cents ? [r.amount_cents] : [])
  const netPercent = feePercent(rewardPool, { member })
  const prizeHint = (reward?: Reward) => {
    if (reward?.amount_cents == null || hiddenPool || lb.blur_rewards) return undefined
    const prize = `Prémio: ${money(reward.amount_cents, reward.currency ?? 'EUR')}`
    if (!automaticAllowed(rewardPool, cashPrizes)) return prize
    return `${prize} · Recebes pelo menos ${money(placeShare(reward.amount_cents, netPercent).netCents, reward.currency ?? 'EUR')}`
  }
  // Fora do período dos prémios, o pódio mostra as views.
  const podiumHeadline = prizePeriod && (rewardPool > 0 || hiddenPool)
    ? <><PrizeAmount blur={lb.blur_rewards || hiddenPool}>{money(rewardPool, rewards.find(r => r.amount_cents != null)?.currency ?? 'EUR')}</PrizeAmount> em prémios</>
    : blurStats ? `Começa em ${startMonth}`
    : `${compactNumber(podium.reduce((sum, row) => sum + row.totalViews, 0))} no pódio`

  const href = (period: string) => {
    const params = new URLSearchParams()
    if (period !== currentPeriod) params.set('periodo', period)
    return `/${lb.slug}${params.size ? `?${params}` : ''}`
  }

  /** Troca de separador com resposta imediata: só vai ao servidor se o período mudar. */
  const go = (period: string, tab: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const target = href(period)
    if (period === periodKey || datasets?.[period]) {
      window.history.pushState(null, '', target)
      return
    }
    startTransition(() => {
      setShownTab(tab)
      router.push(target, { scroll: false })
    })
  }

  const joinHref = `/api/auth/tiktok/start?lb=${encodeURIComponent(lb.slug)}`
  // Quem já participa (ou é o dono) não vê "Participar": vê as suas definições.
  const isClipper = !isOwner && clipperSettings != null
  const canJoin = isActive && !isOwner && !isClipper
  // Só quando o rato pára num clipper (ou ao carregar): passar por cima da tabela pedia o perfil de todos ao servidor.
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(hoverTimer.current), [])
  const loadClipper = (row: ClipperRow) => { clearTimeout(hoverTimer.current); loadClipperDetails(lb.slug, row.participantId, periodKey, moderate && !sandbox).catch(() => {}) }
  const prefetchClipper = (row: ClipperRow) => ({
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      clearTimeout(hoverTimer.current)
      hoverTimer.current = setTimeout(() => loadClipper(row), 250)
    },
    onPointerLeave: () => clearTimeout(hoverTimer.current),
    onPointerDown: (event: PointerEvent) => { if (event.pointerType === 'mouse') loadClipper(row) },
  })

  // Da esquerda para a direita: Pagos/Ganhos, Manual, Definições/Conta e a casa (a primeira, encostada à direita).
  const headerTabs: { key: string; label: string; icon: LucideIcon; onClick: () => void; panel?: boolean }[] = [
    ...(moneyContent != null ? [{ key: 'money', label: 'Prémios', icon: Wallet, onClick: () => showView('money') }] : []),
    { key: 'rules', label: 'Manual', icon: BookOpen, onClick: () => showView('rules') },
    ...(isOwner || isClipper ? [{ key: 'settings', label: isOwner ? 'Definições' : 'Conta', icon: isOwner ? Settings : UserRound, onClick: () => showView('settings') }] : []),
    { key: 'home', label: 'Início', icon: House, onClick: () => showView('home') },
  ]
  // Página Ganhos/Pagos: a tabela do mês atual (sempre por views), para o "em andamento".
  const monthRows = [...(datasets?.[currentPeriod]?.clippers ?? serverClippers)].filter(row => !demoBanned.has(row.participantId))
    .sort((a, b) => b.totalViews - a.totalViews || tieBreak(a, b))
  const prizedPlaces = rewards.filter(r => r.amount_cents != null || r.amount_hidden || r.label).sort((a, b) => a.position - b.position)
  const prizeCurrency = rewards.find(r => r.amount_cents != null)?.currency ?? 'EUR'
  // Clipper: o lugar dele no mês e o prémio desse lugar (para o topo do cartão Prémios).
  const myIndex = clipperParticipantId && !notStarted ? monthRows.findIndex(row => row.participantId === clipperParticipantId) : -1
  const myPosition = myIndex + 1
  const myReward = myIndex >= 0 ? prizedPlaces.find(r => r.position === myPosition) : undefined
  // "Como funciona", último quadrado: só o total em prémios que o streamer pôs este mês (escondido se ele os esconde).
  const prizeBoxPreview = <p className={styles.rulesPrize}>{rewardPool > 0 || hiddenPool
    ? <><PrizeAmount blur={lb.blur_rewards || hiddenPool}>{money(rewardPool, prizeCurrency)}</PrizeAmount> em prémios</>
    : 'Ainda não há prémios este mês'}</p>
  const bottomTabs = headerTabs.map(tab => ({ ...tab, short: tab.label }))
  const activeHeaderTab = view
  // Telemóvel: arrastar para os lados muda de página, pela ordem da barra de baixo (esquerda → direita).
  // Ignora gestos que começam em zonas que já deslizam na horizontal (tabelas, carrosséis), em campos e em painéis.
  const swipeRef = useRef({ order: bottomTabs.map(tab => tab.key), view, showView })
  swipeRef.current = { order: bottomTabs.map(tab => tab.key), view, showView }
  useEffect(() => {
    if (embedded || !signedIn) return
    let start: { x: number; y: number; t: number } | null = null
    const scrollsSideways = (el: Element | null) => {
      for (let node = el; node && node !== document.body; node = node.parentElement) {
        if (node.matches('input, textarea, select, dialog, [role="dialog"], [data-scrub]')) return true
        const { overflowX } = getComputedStyle(node)
        if ((overflowX === 'auto' || overflowX === 'scroll') && node.scrollWidth > node.clientWidth) return true
      }
      return false
    }
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      start = event.touches.length === 1 && window.innerWidth <= 700 && !scrollsSideways(event.target as Element)
        ? { x: touch.clientX, y: touch.clientY, t: Date.now() } : null
    }
    const onEnd = (event: TouchEvent) => {
      if (!start) return
      const touch = event.changedTouches[0]
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      const quick = Date.now() - start.t < 600
      start = null
      if (!quick || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      const { order, view: current, showView: go } = swipeRef.current
      const next = order[order.indexOf(current) + (dx < 0 ? 1 : -1)]
      if (next) go(next as typeof current)
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    return () => { window.removeEventListener('touchstart', onStart); window.removeEventListener('touchend', onEnd) }
  }, [embedded, signedIn])
  // Avisos rápidos: "Sair" na demo e os botões de pagar com o mês ainda em andamento.
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null)
  const showNotice = (message: string) => setNotice({ id: Date.now(), message })
  // Página Prémios: o painel "Entregar prémios" aberto pelos botões Automático/Manual do mês finalizado.
  const [deliveryOpen, setDeliveryOpen] = useState(false)
  // Página Prémios: o "Como funciona" (automático, manual e taxas).
  const [prizeHowOpen, setPrizeHowOpen] = useState(false)

  // Os clips mais vistos publicados este mês (com imagem), para os exemplos do # no "Como funciona".
  // Sem clips este mês (ou competição sem meses), o mais visto de todos.
  const clipsByViews = clips.filter(clip => clip.thumbnail).sort((a, b) => b.views - a.views)
  const monthClips = /^\d{4}-\d{2}$/.test(currentPeriod) ? clipsByViews.filter(clip => clip.publishedAt.startsWith(currentPeriod)) : []
  // 1.º e 2.º mais vistos do mês (um para cada exemplo); a faltar, completa com os mais vistos de sempre.
  const exampleClips = manualClips ?? [...new Set([...monthClips, ...clipsByViews])].slice(0, 2)
  // Cartões de estatísticas e colunas do pódio: usados na página e na pré-visualização do "Como funciona".
  const statItems = [{ label: 'Views da comunidade', shortLabel: 'Views', value: totals.total_views, compact: true, detail: periodLabel(periodKey), icon: TikTokPlay },
            { label: 'Clips publicados', shortLabel: 'Clips', value: totals.total_clips, compact: false, detail: 'Momentos que ficaram', icon: TikTokShare },
            // Soma dos seguidores no TikTok das contas dos clippers que aparecem neste período.
            { label: 'Seguidores totais', shortLabel: 'Seguidores', value: clippers.reduce((sum, row) => sum + (row.followerCount ?? 0), 0), compact: true, detail: 'Dos clippers no TikTok', icon: TikTokFollow },
            { label: 'Likes nos clips', shortLabel: 'Likes', value: totals.total_likes, compact: true, detail: 'O apoio da comunidade', icon: TikTokHeart }]
  const podiumColumns = (interactive: boolean) => [podium[1], podium[0], podium[2]].filter(Boolean).map(row => {
                const index = podium.indexOf(row)
                const reward = !prizePeriod ? undefined : rewards.find(r => r.position === index + 1)
                const prizeText = reward?.amount_cents != null ? money(reward.amount_cents, reward.currency ?? 'EUR') : reward?.amount_hidden ? '' : reward?.label ?? null
                return <button key={row.participantId} type="button" onClick={interactive ? () => setSelectedClipper(row) : undefined} {...(interactive ? prefetchClipper(row) : {})} tabIndex={interactive ? undefined : -1} aria-label={`Ver perfil de ${row.displayName}`} aria-haspopup="dialog" className={`${ranking.podiumColumn} ${ranking[`podiumPlace${index + 1}`]}`}>
                  <span className={ranking.podiumRing}>
                  
                    <Portrait src={row.avatarUrl} name={row.displayName} className={ranking.podiumPortrait} />
                  </span>
                  <strong>{row.displayName}</strong>
                  <span className={ranking.podiumPill} title={prizeHint(reward)}>{prizePeriod ? <Gift size={10} /> : <TikTokPlay size={10} />}<PrizeAmount blur={reward?.amount_hidden || (lb.blur_rewards && reward?.amount_cents != null)}>{prizeText ?? (blurStats ? <BlurredStat /> : compactNumber(row.totalViews))}</PrizeAmount></span>
                  <span className={ranking.podiumBlock}>
                    <PodiumSurface place={index + 1} />
                    <Laurel className={ranking.podiumWreath} />
                    <span className={ranking.podiumNumber}>{index + 1}</span>
                  </span>
                </button>
              })
  // A página como a vê quem ainda não participa (cabeçalho, relógio, estatísticas, separadores e pódio), sem nada clicável.
  // O "Como funciona" mostra-a em miniatura e anima o "Participar".
  const renderJoinPreview = ({ buttonRef, buttonClassName }: JoinPreviewState) => <div className={styles.page} style={{ minHeight: 0 }} inert>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={styles.identity}>
          <span className={`inline-flex shrink-0 ${verified ? styles.avatarVerified : ''}`}>
            <Portrait src={avatar} name={name} />
            {verified && <span className={styles.verified}><BadgeCheck strokeWidth={2.25} aria-hidden="true" /></span>}
          </span>
          <div>
            <strong>{name}</strong>
            <span className={styles.identityPlatforms}>
              <PlatformIcon platform={platform} />
              <span className={styles.streamStatus} data-live={liveStatus === true}>
                <i aria-hidden="true" />{liveStatus === undefined ? 'Estado indisponível' : liveStatus ? 'Em direto' : 'Offline'}
              </span>
            </span>
          </div>
        </div>
        <div className={styles.headerActions}>
          <span ref={buttonRef} className={`${styles.primaryButton} ${buttonClassName}`}>Participar</span>
        </div>
      </div>
    </header>
    <div className={styles.main}>
      {clockFor && <section className={summary.timerSection}><CompetitionClock target={clockFor} label={notStarted ? 'A competição começa em' : undefined} /></section>}
      <section className={summary.stats}>
        {statItems.map(stat => <div className={summary.stat} key={stat.label}>
          <span className={summary.statLabel}><span className={summary.statLabelFull}>{stat.label}</span><span className={summary.statLabelShort}>{stat.shortLabel}</span><span className={summary.statIcon}><stat.icon size={20} /></span></span>
          <strong><AnimatedNumber value={stat.value} compact={stat.compact} /></strong><span>{stat.detail}</span>
        </div>)}
      </section>
      <section className={ranking.section}>
        <div className={ranking.panel}>
          <div className={ranking.header}>
            <div className={ranking.tableToolbar}>
              <nav className={ranking.tabs}>
                <a aria-current="page">{periods.length > 1 ? 'Este mês' : 'Mais views'}</a>
                <a>Esta semana</a>
                {periods.length > 1 && <a>De sempre</a>}
              </nav>
            </div>
          </div>
          {podium.length > 0 && <div className={ranking.podiumRow}>
            <div className={`${ranking.podiumStage} ${blurStats ? ranking.podiumBlurred : ''}`}>{podiumColumns(false)}</div>
            <div className={ranking.podiumHeadline}>
              <span className={ranking.howItWorks}>Como funciona</span>
              <strong>{podiumHeadline}</strong>
              {!blurStats && <span><Clock size={12} />{periodLabel(periodKey)}</span>}
            </div>
          </div>}
        </div>
      </section>
    </div>
  </div>

  // Um só botão: o Manual (livro) ou, com o Manual aberto, a casa, que volta à página do streamer.
  const manualButton = (className = '') => {
    const open = view === 'rules'
    const label = open ? 'Início' : 'Manual', Icon = open ? House : BookOpen
    return <button type="button" className={`press ${styles.manualTab} ${className}`} aria-label={label} title={label} onClick={() => showView(open ? 'home' : 'rules')}><Icon size={18} strokeWidth={1.5} aria-hidden="true" /></button>
  }
  // Streamer Demo (e o exemplo da página inicial): no telemóvel, o Manual ocupa o lugar do Sair.
  const demoPage = sandbox && lb.slug === SANDBOX_SLUG

  return <div className={styles.page} data-product-page data-embedded={embedded || !signedIn || undefined}>
    {!demo && <AutoRefresh seconds={300} />}

    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={styles.identity}>
          {/* Membros (adesão anual): selo de verificado no canto superior direito da foto, que fica recortada à volta dele. */}
          <Link href={`/${lb.slug}`} aria-label={name} className={`inline-flex shrink-0 ${verified ? styles.avatarVerified : ''}`}>
            <Portrait src={avatar} name={name} />
            {verified && <span className={styles.verified} role="img" aria-label="Membro" data-tip="Membro"><BadgeCheck strokeWidth={2.25} aria-hidden="true" /></span>}
          </Link>
          <div>
            <Link href={`/${lb.slug}`}><strong>{name}</strong></Link>
            <span className={styles.identityPlatforms}>
              <PlatformIcon platform={platform} />
              <span className={styles.streamStatus} data-live={liveStatus === true} title={demo ? 'Estado ilustrativo da demonstração' : undefined}>
                <i aria-hidden="true" />{liveStatus === undefined ? 'Estado indisponível' : liveStatus ? 'Em direto' : 'Offline'}
              </span>
            </span>
          </div>
        </div>
        <div className={styles.headerActions}>
          {/* Sem sessão iniciada (sem os outros ícones): um quadrado à esquerda do Participar, igual aos do cabeçalho.
              Na página do streamer é o Manual (livro); no Manual passa a ser a casa, que volta à página do streamer. */}
          {!signedIn && manualButton()}
          {canJoin && <a className={`${styles.primaryButton} press`} href={joinHref}>Participar</a>}
          {/* Ícones como separadores: Início, Manual, Pagos/Ganhos e Definições/Conta. O selecionado tem um fundo
              que desliza para o ícone do painel aberto; sem painel aberto, fica na casa. */}
          {signedIn && <nav className={styles.iconTabs} aria-label="Páginas" style={{ '--tab': Math.max(0, headerTabs.findIndex(tab => tab.key === activeHeaderTab)) } as CSSProperties}>
            <span className={styles.iconIndicator} aria-hidden="true" />
            {headerTabs.map(tab => {
              const current = tab.key === activeHeaderTab
              const icon = <tab.icon size={18} strokeWidth={1.5} aria-hidden="true" />
              return <button key={tab.key} type="button" onClick={tab.onClick} aria-haspopup={tab.panel ? 'dialog' : undefined} aria-label={tab.label} title={tab.label} aria-current={current ? 'page' : undefined} data-tab={tab.key} className={styles.iconTab}>{icon}</button>
            })}
          </nav>}
          {/* Sair: porta vermelha à direita da casa (o dono e os clippers). Na demo só mostra o aviso. */}
          {demoPage && signedIn && manualButton(styles.phoneManual)}
          {signedIn && (isOwner || isClipper) && (sandbox
            ? <button type="button" onClick={() => showNotice(DEMO_BLOCKED)} aria-label="Sair" title="Sair" className={`press ${styles.signOut} ${demoPage ? styles.signOutDesktop : ''}`}><LogOut size={18} strokeWidth={1.5} aria-hidden="true" /></button>
            : <form action={isOwner ? streamerSignOutAction : clipperSignOutAction}>
              <input type="hidden" name="slug" value={lb.slug} />
              <button type="submit" aria-label="Sair" title="Sair" className={`${styles.signOut} press`}><LogOut size={18} strokeWidth={1.5} aria-hidden="true" /></button>
            </form>)}
        </div>
      </div>
    </header>
    {notice && <Toast key={notice.id} message={notice.message} onDone={() => setNotice(null)} />}

    {/* Telemóvel: barra fixa em baixo com Pagos/Ganhos, Manual, Definições/Conta e Início. */}
    {/* Arrastar o dedo pela barra vai mudando para a página que está por baixo dele. */}
    {!embedded && signedIn && <nav className={styles.bottomBar} aria-label="Páginas" data-scrub onTouchMove={event => {
      const touch = event.touches[0]
      const key = touch && document.elementFromPoint(touch.clientX, touch.clientY)?.closest<HTMLElement>('[data-tab]')?.dataset.tab
      const { view: current, showView: go } = swipeRef.current
      if (key && key !== current) go(key as typeof current)
    }} style={{ '--tab': Math.max(0, bottomTabs.findIndex(tab => tab.key === activeHeaderTab)), '--tabs': bottomTabs.length, '--shown': bottomTabs.some(tab => tab.key === activeHeaderTab) ? 1 : 0 } as CSSProperties}>
      <span className={styles.bottomIndicator} aria-hidden="true" />
      {bottomTabs.map(tab => {
        const current = tab.key === activeHeaderTab
        const content = <><tab.icon size={19} strokeWidth={1.6} aria-hidden="true" /><span>{tab.short}</span></>
        return <button key={tab.key} type="button" onClick={tab.onClick} aria-haspopup={tab.panel ? 'dialog' : undefined} aria-current={current ? 'page' : undefined} data-tab={tab.key} className={styles.bottomTab}>{content}</button>
      })}
    </nav>}

    <main className={styles.main}>
      <h1 className={styles.srOnly}>{lb.name} · {name}</h1>
      {view === 'rules' ? <RulesPage slug={lb.slug} prizeBox={prizeBoxPreview} clips={exampleClips} renderPreview={renderJoinPreview} renderClimb={step => <ClimbTable top={monthRows.slice(0, 5)} step={step} />} className={styles.rulesPage} title={<h2 id="rules-title" className={styles.rulesTitle}>Como funciona</h2>} /> : view === 'settings' ? <section className={`${styles.rulesPage} ${styles.settingsPage} ${styles.pageEnter}`} aria-labelledby="settings-title">
        <h2 id="settings-title" className={styles.rulesTitle}>{isOwner ? 'Definições' : 'Conta'}</h2>
        {/* Depois de "Terminar sessão" já não há definições: a página volta ao início sozinha. */}
        {isOwner ? sandbox ? <DemoSandbox leaderboard={lb} rewards={rewards} avatar={avatar} onSave={edits => setDemoEdits(current => ({ ...current, ...edits }))}>{settingsContent}</DemoSandbox> : settingsContent : clipperSettings}
      </section> : view === 'money' ? <section className={`${styles.rulesPage} ${styles.pageEnter}`} aria-labelledby="money-title">
        {/* "Como funciona" pequeno à direita do título: o que é o automático e o manual, e as taxas. */}
        <div className={styles.moneyTitleRow}>
          <h2 id="money-title" className={styles.rulesTitle}>Prémios</h2>
          {isOwner && <button type="button" className={styles.moneyHow} onClick={() => setPrizeHowOpen(true)} aria-haspopup="dialog"><Info size={14} strokeWidth={2} aria-hidden="true" />Como funciona</button>}
        </div>
        {isOwner && prizeHowOpen && <SettingsDrawer title="Como funciona" closeLabel="Fechar" onClose={() => setPrizeHowOpen(false)}><PrizeHowItWorks free={shownPrize ? feeFreePeriod(shownPrize.periodKey) : feeFreePeriod(currentPeriodKey(lb))} /></SettingsDrawer>}
        {/* Mês acabado e por entregar: "Finalizado", com os vencedores e os botões já ativos (Manual laranja, Automático branco). */}
        {isOwner && shownPrize && !shownPrize.processing && <>
          <h3 className={styles.moneyHeading}><HoloBadge>Finalizado · {shownPrize.periodName}</HoloBadge></h3>
          <div className={styles.moneyCard}>
            <strong className={styles.moneyBig}>{money(shownPrize.amountCents, prizeCurrency)}</strong>
            <ul className={styles.moneyList}>{shownPrize.winners.map(winner => <li key={winner.position}>
              <span>{winner.position}.º · {winner.name}</span><span>{money(winner.amountCents, prizeCurrency)}</span>
            </li>)}</ul>
            <div className={styles.moneyActions}>
              <button type="button" className={`${hero.btn} ${hero.rainbow}`} onClick={() => sandbox ? showNotice(DEMO_BLOCKED) : setDeliveryOpen(true)}><span>Automático</span></button>
              <button type="button" className={`${hero.btn} ${hero.primary}`} onClick={() => sandbox ? showNotice(DEMO_BLOCKED) : setDeliveryOpen(true)}>Manual</button>
            </div>
          </div>
          {deliveryOpen && <PrizeDeliveryDrawer prize={shownPrize} leaderboardId={lb.id} returnTo={`/${lb.slug}?pagina=premios`} member={member} onClose={() => setDeliveryOpen(false)} />}
        </>}
        {!(isOwner && shownPrize && !shownPrize.processing && shownPrize.periodKey === currentPeriod) && <>
        <h3 className={styles.moneyHeading}><HoloBadge>{notStarted ? `Começa em ${startMonth}` : `Em andamento · ${periodLabel(currentPeriod)}`}</HoloBadge></h3>
        {/* O mesmo cartão para o dono e para os clippers: o total e quem está em cada lugar com prémio. Os botões são só do dono.
            Prémios escondidos pelo streamer: os clippers só veem o valor no fim do mês. */}
        <div className={styles.moneyCard}>
          {prizedPlaces.length === 0 ? <p className={styles.moneyMuted}>{isOwner ? 'Ainda não definiste prémios para este mês.' : 'Ainda não há prémios para este mês.'}</p> : <>
            {/* Clipper: à esquerda o que recebe no lugar em que está, à direita esse lugar. O dono vê o total. */}
            {isOwner ? <strong className={styles.moneyBig}>{money(rewardPool, prizeCurrency)}</strong>
              : <div className={styles.moneyMine}>
                <strong className={styles.moneyBig}>{!myReward ? money(0, prizeCurrency)
                  : lb.blur_rewards || myReward.amount_hidden ? '?' : myReward.amount_cents != null ? money(myReward.amount_cents, myReward.currency ?? prizeCurrency) : myReward.label}</strong>
                <span className={styles.moneyPlace}>{myPosition > 0 ? `${myPosition}.º lugar` : 'Sem lugar'}</span>
              </div>}
            <ul className={styles.moneyList}>{prizedPlaces.map(reward => {
              const holder = notStarted ? undefined : monthRows[reward.position - 1]
              const hidden = !isOwner && (lb.blur_rewards || reward.amount_hidden)
              return <li key={reward.position}><span>{reward.position}.º · {holder?.displayName ?? 'Lugar por ocupar'}</span>
                <span>{hidden ? '—' : reward.amount_cents != null ? money(reward.amount_cents, reward.currency ?? 'EUR') : reward.label ?? '—'}</span></li>
            })}</ul>
            {/* As duas formas de entregar, ainda fechadas: só abrem quando o mês acabar (aí aparece a "Entrega de prémios"). */}
            {isOwner && <div className={styles.moneyActions}>
              {['Automático', 'Manual'].map(label => <button key={label} type="button" aria-disabled="true" className={styles.moneyAction}
                onClick={() => showNotice(notStarted ? `A competição só começa em ${startMonth}: dá para entregar os prémios quando esse mês acabar.` : 'O mês ainda está em andamento: dá para entregar os prémios quando acabar.')}>{label}</button>)}
            </div>}
          </>}
          {/* Clipper com prémios por levantar: o "Levantar" fica dentro do cartão, como os botões do streamer. */}
          {!isOwner && withdrawContent != null && <div className={styles.moneyWithdraw}>{withdrawContent}</div>}
        </div>
        </>}
        <h3 className={styles.moneyHeading}>Histórico</h3>
        {moneyContent}
      </section> : <div className={homeEnter ? styles.homeEnter : styles.homeStill}>
        {isOwner && shownPrize ? <section className={summary.timerSection} aria-label="Entregar prémios">
          {/* Prémios por entregar: o quadrado abre a página Prémios (Finalizado, com os botões Automático e Manual). */}
          <PrizeDueBanner prize={shownPrize} leaderboardId={lb.id} returnTo={`/${lb.slug}`} member={member} onOpen={() => showView('money')} />
        </section> : clockFor && <section className={summary.timerSection} aria-label={notStarted ? 'Início da competição' : 'Fim da competição'}>
          <CompetitionClock target={clockFor} label={notStarted ? 'A competição começa em' : undefined} onEnd={isOwner && !notStarted ? endClock : undefined} />
        </section>}

        <section className={summary.stats} aria-label="Estatísticas da competição">
          {statItems.map(stat => {
              const content = <>
              <span className={summary.statLabel}><span className={summary.statLabelFull}>{stat.label}</span><span className={summary.statLabelShort}>{stat.shortLabel}</span><span className={summary.statIcon}><stat.icon size={20} /></span></span>
              <strong><AnimatedNumber value={stat.value} compact={stat.compact} /></strong><span>{stat.detail}</span>
              </>
              // Só o streamer abre as estatísticas; para os outros os cartões continuam só informativos.
              return isOwner && !notStarted ? <button type="button" className={summary.stat} key={stat.label} onClick={() => setInsightsOpen(true)}
                onPointerEnter={() => { loadInsights(lb.slug, insightsPeriod).catch(() => {}) }} aria-haspopup="dialog" title="Ver estatísticas">{content}</button>
                : <div className={summary.stat} key={stat.label}>{content}</div>
            })}
        </section>

        <section className={ranking.section} id="ranking" aria-labelledby="ranking-title">
          <div className={ranking.panel}>
          <div className={ranking.header}>
          <h2 id="ranking-title" className={styles.srOnly}>Classificação dos Clippers</h2>
          <div className={ranking.tableToolbar}>
            <nav className={ranking.tabs} aria-label="Ordenação da competição">
              <Link href={href(currentPeriod)} onClick={go(currentPeriod, 'views')} scroll={false} aria-current={shownTab === 'views' ? 'page' : undefined}>{periods.length > 1 ? 'Este mês' : 'Mais views'}</Link>
              <Link href={href(WEEK_PERIOD)} onClick={go(WEEK_PERIOD, 'week')} scroll={false} aria-current={shownTab === 'week' ? 'page' : undefined}>Esta semana</Link>
              {periods.length > 1 && <Link href={href(ALL_TIME)} onClick={go(ALL_TIME, 'history')} scroll={false} aria-current={shownTab === 'history' ? 'page' : undefined}>De sempre</Link>}
            </nav>
          </div>
          </div>

          {podium.length > 0 && <div key={`podium-${periodKey}`} className={ranking.podiumRow} style={isPending ? { opacity: .55, transition: 'opacity 150ms' } : undefined} aria-label={isWeek ? 'Pódio da semana' : isHistory ? 'Pódio de sempre' : 'Pódio do mês'}>
            {/* Antes do início ainda não há lugares: o pódio fica todo desfocado e sem cliques. */}
            <div className={`${ranking.podiumStage} ${blurStats ? ranking.podiumBlurred : ''}`} inert={blurStats} aria-hidden={blurStats || undefined}>
              {podiumColumns(!blurStats)}
            </div>
            <div className={ranking.podiumHeadline}>
              <button className={ranking.howItWorks} onClick={() => showView('rules')}>Como funciona</button>
              <strong>{podiumHeadline}</strong>
              {!blurStats && <span><Clock size={12} />{periodLabel(periodKey)}</span>}
            </div>
          </div>}

          <div className={ranking.tableScroll} style={isPending ? { opacity: .55, transition: 'opacity 150ms' } : undefined} aria-busy={isPending} tabIndex={0} role="region" aria-label="Estatísticas dos clippers">
            <table className={ranking.table}>
              <thead><tr>
                <th scope="col">Rank</th><th scope="col">Clipper</th>
                <th scope="col" aria-sort="descending">{periodKey === ALL_TIME ? 'Views totais' : isWeek ? 'Views na semana' : 'Views no mês'}</th>
                <th scope="col">Média / TikTok</th>
                <th scope="col">Likes</th><th scope="col">Seguidores</th><th scope="col">Clips</th><th scope="col">Prémios</th>
              </tr></thead>
              <tbody ref={tableBody}>{rows.map((row, i) => {
                const position = i + 1
                const reward = prizePeriod ? rewards.find(r => r.position === position) : undefined
                const prize = reward?.amount_cents != null ? money(reward.amount_cents, reward.currency ?? 'EUR') : reward?.amount_hidden ? '' : reward?.label
                return <tr key={row.participantId} data-id={row.participantId} className={ranking.clipperRow} onClick={() => setSelectedClipper(row)} {...prefetchClipper(row)}>
                  <td>{blurStats ? <span className={`${ranking.position} ${ranking.positionBlurred}`} role="img" aria-label="Lugar por definir" />
                    : <span className={`${ranking.position} ${position <= 3 ? ranking[`rank${position}`] : ''}`}>{position <= 3 && <Laurel className={ranking.positionWreath} />}<span className={ranking.positionNumber}>{position}</span></span>}</td>
                  <td><button type="button" className={ranking.clipperCell} aria-haspopup="dialog" title={`Ver perfil de ${row.displayName}`}><Portrait src={row.avatarUrl} name={row.displayName} /><strong>{row.displayName}</strong></button></td>
                  <td className={ranking.viewsCell}>{blurStats ? <BlurredStat /> : compactNumber(row.totalViews)}</td>
                  <td className={ranking.viewsCell}>{blurStats ? <BlurredStat /> : compactNumber(row.avgViews)}</td>
                  <td className={ranking.viewsCell}>{blurStats ? <BlurredStat /> : compactNumber(row.totalLikes)}</td>
                  <td className={ranking.viewsCell}>{blurStats ? <BlurredStat /> : row.followerCount == null ? '—' : compactNumber(row.followerCount)}</td>
                  <td className={ranking.viewsCell}>{blurStats ? <BlurredStat text="00" /> : fullNumber(row.videoCount)}</td>
                  <td className={ranking.prizeCell} title={reward?.amount_hidden || (lb.blur_rewards && reward?.amount_cents != null) ? undefined : prizeHint(reward) ?? prize ?? undefined}><PrizeAmount blur={reward?.amount_hidden || (lb.blur_rewards && reward?.amount_cents != null)}>{prize ?? '—'}</PrizeAmount></td>
                </tr>
              })}</tbody>
            </table>
          </div>
          {rows.length === 0 && <div className={styles.empty}><Users size={24} /><h3>A corrida começa contigo</h3><p>Ainda não há participantes nesta competição.</p>{canJoin && <a className={`${styles.primaryButton} press`} href={joinHref}>Participar</a>}</div>}
          </div>
        </section>

        <LivesView demo={demo} initialLives={lives} timezone={lb.timezone} clips={clips} removedClips={removedClips}
          onRemoveClip={moderate ? clip => setClipTarget({ id: clip.id, title: clip.title, author: clip.authorName, publishedAt: clip.publishedAt, thumbnail: clip.thumbnail }) : undefined} />
      </div>}

      <footer className={styles.siteFooter}>
        <p className={styles.siteFooterNote}>{demo ? 'Página de demonstração · ' : ''}<Link href="/">© {new Date().getFullYear()} farmerrr</Link></p>
      </footer>
    </main>

    {insightsOpen && isOwner && <InsightsDrawer key={insightsPeriod} slug={lb.slug} periodKey={insightsPeriod} onClose={() => setInsightsOpen(false)} />}
    {selectedClipper && <ClipperDialog key={`${selectedClipper.participantId}-${periodKey}`} clipper={selectedClipper} slug={lb.slug} periodKey={periodKey} onClose={() => setSelectedClipper(null)}
      onBan={isOwner && (!demo || sandbox) ? () => { setBanTarget(selectedClipper); setSelectedClipper(null) } : undefined}
      moderation={moderate ? { removed: removedClips, version: clipsVersion, local: sandbox,
        onRemove: video => setClipTarget({ id: video.id, title: video.caption ?? 'Clip sem título', author: selectedClipper.displayName, publishedAt: video.published_at, thumbnail: video.thumbnail_url }) } : undefined} />}
    {clipTarget && <ExcludeClipDialog key={clipTarget.id} leaderboardId={lb.id} clip={clipTarget} local={sandbox} onClose={() => setClipTarget(null)}
      closedMonth={/^\d{4}-\d{2}$/.test(currentPeriod) && clipTarget.publishedAt.slice(0, 7) < currentPeriod}
      onExcluded={() => dissolveClip(clipTarget)} />}
    {banTarget && <BanClipperDialog key={banTarget.participantId} leaderboardId={lb.id} participantId={banTarget.participantId} name={banTarget.displayName} onClose={() => setBanTarget(null)}
      onConfirm={sandbox ? () => setDemoBanned(current => new Set(current).add(banTarget.participantId)) : undefined} />}
  </div>
}
