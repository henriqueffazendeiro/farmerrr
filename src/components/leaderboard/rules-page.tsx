'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { CircleHelp, MessageCircle, QrCode, UserRound, X } from 'lucide-react'
import { TikTokHeart, TikTokShare } from './tiktok-stat-icons'
import { compactNumber } from '@/lib/format'
import { liveTagFor, type LiveClip } from '@/components/lives/live-clips'
import styles from './rules-page.module.css'

/* Página das Regras ao estilo "explicador": cada regra é uma frase forte, uma linha de contexto e
   um pequeno ecrã do site com que se pode mexer. O cabeçalho da página do streamer fica igual. */

type Props = {
  slug?: string
  /** Clips verdadeiros da página (1.º e 2.º mais vistos do mês), um para cada exemplo do #. */
  clips?: LiveClip[]
  /** A página do streamer (a verdadeira, sem cliques) para a animação do primeiro quadrado. */
  renderPreview: (state: JoinPreviewState) => ReactNode
  /** A tabela de classificação em miniatura, no passo `step` da subida (0..5). */
  renderClimb: (step: number) => ReactNode
  /** A caixa do mês da página Prémios (Em andamento), só para ver. */
  prizeBox: ReactNode
  /** O título da página (o mesmo estilo de "Prémios"). */
  title: ReactNode
  className?: string
  /** O vídeo/imagem do "Como funciona" e o aviso de desqualificação, vindos da página. */
  children?: ReactNode
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(query.matches)
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/** Fica true quando o elemento entra no ecrã (uma vez). */
function useInView<T extends Element>() {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || inView) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setInView(true); observer.disconnect() }
    }, { threshold: 0.4 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [inView])
  return [ref, inView] as const
}

function Block({ lead, children, demo, wide, full, bare, phone, plain }: { lead?: ReactNode; children?: ReactNode; demo: ReactNode; wide?: boolean; full?: boolean; bare?: boolean; phone?: boolean; plain?: boolean }) {
  return <li className={`${styles.card} ${wide ? styles.cardWide : ''} ${full ? styles.cardFull : ''} ${bare ? styles.cardBare : ''} ${phone ? styles.cardPhone : ''}`}>
    {lead && <h3 className={styles.cardText}><strong>{lead}</strong> {children}</h3>}
    <div className={bare ? styles.demoBare : phone ? styles.demoPhone : plain ? styles.demoBottom : styles.demo}>{demo}</div>
  </li>
}

/** O que a pré-visualização da página recebe para desenhar o botão "Participar" animado. */
export type JoinPreviewState = { buttonRef: Ref<HTMLSpanElement>; buttonClassName: string }

/* 1. Participar: a página do streamer, igual à verdadeira, em miniatura. A câmara aproxima-se até "Participar" ficar no
   centro, o cursor carrega (o botão só afunda) e volta a afastar-se. Corre em ciclo quando aparece no ecrã. */
const JOIN_TIMELINE = [1200, 1700, 260, 1300, 2200] // duração de cada fase, em ms (o zoom leva 1000; os outros 700 são a pausa antes do clique)
const JOIN_ZOOM = 2.7 // o botão fica do mesmo tamanho de antes; a página é que ocupa mais a janela
const PAGE_WIDTH = 1000 // a largura a que a página é desenhada antes de ser reduzida (estreita, para o conteúdo encher a janela)
// No telemóvel, a página aparece como no telemóvel: desenhada à largura de um ecrã de telemóvel, com menos zoom e um toque em vez do cursor.
const PHONE_PAGE_WIDTH = 390
const PHONE_ZOOM = 3.4 // perto o suficiente para só se ver o "Participar"
function useIsPhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)')
    const update = () => setPhone(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone
}
function JoinDemo({ slug, renderPreview }: { slug?: string; renderPreview: (state: JoinPreviewState) => ReactNode }) {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>()
  const stage = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const joinButton = useRef<HTMLSpanElement>(null)
  const phone = useIsPhone()
  const pageWidth = phone ? PHONE_PAGE_WIDTH : PAGE_WIDTH
  const zoom = phone ? PHONE_ZOOM : JOIN_ZOOM
  // 0 página inteira · 1 aproxima-se de "Participar" · 2 clica (o botão só afunda, não muda) · 3 fica perto · 4 afasta-se
  const [phase, setPhase] = useState(0)
  const [box, setBox] = useState<{ scale: number; x: number; y: number; w: number; h: number } | null>(null)
  useEffect(() => {
    if (!inView) return
    if (reduced) { setPhase(4); return }
    const id = setTimeout(() => setPhase(value => (value + 1) % JOIN_TIMELINE.length), JOIN_TIMELINE[phase])
    return () => clearTimeout(id)
  }, [inView, reduced, phase])
  // Escala da página e centro do botão (em pontos da janela, sem zoom). Proporções, por isso serve a meio do zoom.
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => {
      const button = joinButton.current?.getBoundingClientRect()
      const pageBox = page.current?.getBoundingClientRect()
      const scale = el.clientWidth / pageWidth
      if (!button || !pageBox || !pageBox.width) return
      const ratio = pageWidth / pageBox.width
      setBox({ scale, w: el.clientWidth, h: el.clientHeight,
        x: (button.left - pageBox.left + button.width / 2) * ratio * scale, y: (button.top - pageBox.top + button.height / 2) * ratio * scale })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [pageWidth])
  const zoomed = phase >= 1 && phase <= 3
  const transform = zoomed && box ? `translate(${box.w / 2 - box.x * zoom}px, ${box.h / 2 - box.y * zoom}px) scale(${zoom})` : 'none'
  const cursor = box ? zoomed ? { x: box.w / 2 + 6, y: box.h / 2 + 6 } : { x: box.w * .7, y: box.h * .8 } : null
  return <div ref={ref} className={styles.win} aria-hidden="true">
    <div className={styles.winBar}>
      <span className={styles.winDots}><i /><i /><i /></span>
      farmerrr.pt/{slug ?? 'streamer'}
    </div>
    <div ref={stage} className={styles.mini}>
      <div className={`${styles.miniZoom} ${zoomed ? styles.zoomedIn : ''}`} style={{ transform }}>
        <div ref={page} className={styles.miniPage} style={{ width: pageWidth, transform: `scale(${box?.scale ?? 0.5})` }}>
          {renderPreview({ buttonRef: joinButton, buttonClassName: `${styles.previewJoin} ${phase === 2 ? styles.pressed : ''}` })}
        </div>
      </div>
      {/* Telemóvel: um toque no botão (sem cursor). */}
      {phone && box && zoomed && !reduced && <span className={`${styles.tap} ${phase === 2 ? styles.tapOn : ''}`} style={{ left: box.w / 2, top: box.h / 2 }} />}
      {cursor && !phone && !reduced && <span className={styles.cursor} style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}>
        <svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.9-4.6 3 6.9 3.1-1.4-3-6.7h6.7z" fill="#fff" stroke="#000" strokeWidth="1.4" strokeLinejoin="round" /></svg>
      </span>}
    </div>
  </div>
}

/* Moldura de iPhone prateado, desenhada nas medidas de um iPhone Pro (1350 x 2760): aro de metal com o brilho
   em camadas, moldura preta e botões de lado. O ecrã fica por cima, no buraco do meio. */
const SILVER = ['#d9d9d9', '#a2a2a1', '#747472', '#8b8b89', '#ababab', '#c1c1c0', '#d8d8d7', '#ebebea', '#848482']
function PhoneFrame() {
  const body = { x: 25, y: 21, w: 1300, h: 2719, r: 262 }
  const band = 18 // largura do aro de metal; a moldura preta vem a seguir
  return <svg className={styles.phoneFrame} viewBox="0 0 1350 2760" preserveAspectRatio="none">
    <defs>
      <linearGradient id="phone-button" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#8a8a88" /><stop offset=".5" stopColor="#e6e6e5" /><stop offset="1" stopColor="#9c9c9b" />
      </linearGradient>
    </defs>
    {/* Botões: ação e volume à esquerda, ligar à direita. */}
    {[[580, 125], [797, 203], [1054, 203]].map(([top, height]) => <rect key={top} x="17" y={top} width="12" height={height} rx="5" fill="url(#phone-button)" />)}
    <rect x="1321" y="867" width="12" height="321" rx="5" fill="url(#phone-button)" />
    {/* Aro: retângulos cada vez mais pequenos, do tom de fora para o de dentro. */}
    {SILVER.map((color, index) => {
      const inset = index * band / SILVER.length
      return <rect key={color + index} x={body.x + inset} y={body.y + inset} width={body.w - inset * 2} height={body.h - inset * 2} rx={body.r - inset} fill={color} />
    })}
    <rect x={body.x + band} y={body.y + band} width={body.w - band * 2} height={body.h - band * 2} rx={body.r - band} fill="#000" />
    <rect x={body.x + band + 4} y={body.y + band + 4} width={body.w - band * 2 - 8} height={body.h - band * 2 - 8} rx={body.r - band - 4} fill="none" stroke="#2a2a2a" strokeWidth="3" />
  </svg>
}

/* 2. Uma conta, um streamer: depois de carregar em "Participar", o telemóvel mostra a página "Entrar no TikTok"
   (sempre aberta); o dedo toca numa opção e aparece o loading do TikTok. Corre em ciclo quando aparece no ecrã. Só ilustração: nada é clicável. */
const PHONE_TIMELINE = [2800, 300, 2600] // página parada · toque · loading (devagar, para não cansar)
const LOGIN_OPTIONS: { label: string; icon: ReactNode }[] = [
  { label: 'Usar QR code', icon: <QrCode strokeWidth={2} /> },
  { label: 'Usar telefone/e-mail/nome de usuário', icon: <UserRound strokeWidth={2} /> },
  { label: 'Continuar com Facebook', icon: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#0866ff" /><path fill="#fff" d="M13.4 19.5v-6h2l.3-2.4h-2.3V9.6c0-.7.2-1.1 1.2-1.1h1.2V6.3a17 17 0 0 0-1.8-.1c-1.8 0-3 1.1-3 3.1v1.8h-2v2.4h2v6z" /></svg> },
  { label: 'Continuar com Google', icon: <svg viewBox="0 0 24 24"><path fill="#4285f4" d="M22 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.6a4.8 4.8 0 0 1-2.1 3.2v2.6h3.4c2-1.8 3.1-4.5 3.1-7.6z" /><path fill="#34a853" d="M12 22.5c2.8 0 5.2-.9 6.9-2.5l-3.4-2.6c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.7v2.7A10.5 10.5 0 0 0 12 22.5z" /><path fill="#fbbc05" d="M6.2 14.1a6.3 6.3 0 0 1 0-4.2V7.2H2.7a10.5 10.5 0 0 0 0 9.6z" /><path fill="#ea4335" d="M12 5.7c1.5 0 2.9.5 4 1.5l3-3A10.5 10.5 0 0 0 2.7 7.2l3.5 2.7C7 7.5 9.3 5.7 12 5.7z" /></svg> },
  { label: 'Continuar com X', icon: <svg viewBox="0 0 24 24"><path fill="#000" d="M17.8 3h3.1l-6.7 7.6L22 21h-6.2l-4.8-6.3L5.5 21H2.4l7.2-8.2L2 3h6.3l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" /></svg> },
  { label: 'Continuar com Apple', icon: <svg viewBox="0 0 24 24"><path fill="#000" d="M16.4 12.6c0-2.5 2-3.6 2.1-3.7a4.6 4.6 0 0 0-3.6-2c-1.5-.2-3 .9-3.7.9-.8 0-2-.9-3.2-.8-1.7 0-3.2 1-4 2.4-1.7 3-.5 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.4-1-2.4-3.8zM14 5.2c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z" /></svg> },
]
const TAPPED_OPTION = 1 // "Usar telefone/e-mail/nome de usuário"
function OneAccountDemo() {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!inView) return
    if (reduced) { setStep(0); return }
    const id = setTimeout(() => setStep(value => (value + 1) % PHONE_TIMELINE.length), PHONE_TIMELINE[step])
    return () => clearTimeout(id)
  }, [inView, reduced, step])
  return <div ref={ref} className={styles.phone} aria-hidden="true">
    <PhoneFrame />
    <div className={styles.phoneScreen}>
      <span className={styles.phoneIsland} />
      <div className={styles.loginStatus}><span>9:41</span><span className={styles.loginStatusIcons}>
        {/* Rede, Wi-Fi e bateria, como na barra do iOS. */}
        <svg viewBox="0 0 18 12" style={{ width: '4.6cqw' }}><rect x="0" y="8" width="3" height="4" rx=".8" /><rect x="5" y="5.5" width="3" height="6.5" rx=".8" /><rect x="10" y="3" width="3" height="9" rx=".8" /><rect x="15" y="0" width="3" height="12" rx=".8" /></svg>
        <svg viewBox="0 0 16 12" style={{ width: '4.2cqw' }}><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .4C5.2.4 2.6 1.5.8 3.3L2 4.6a8.6 8.6 0 0 1 6-2.4zm0 3.6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.6 6.6 0 0 0 8 4c-1.8 0-3.4.7-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3zm0 3.5c-.6 0-1.2.2-1.6.6L8 11.6l1.6-1.7c-.4-.4-1-.6-1.6-.6z" /></svg>
        <svg viewBox="0 0 27 12" style={{ width: '6.8cqw' }}><rect x=".5" y=".5" width="22" height="11" rx="3.2" fill="none" stroke="currentColor" strokeOpacity=".4" /><rect x="2" y="2" width="19" height="8" rx="2" /><path d="M24.2 4v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fillOpacity=".45" /></svg>
      </span></div>
      <div className={styles.login}>
        <div className={styles.loginTop}><X strokeWidth={2.2} /><CircleHelp strokeWidth={2} /></div>
        <p className={styles.loginTitle}>Entrar no TikTok</p>
        <p className={styles.loginSub}>Gerencie sua conta, confira notificações, comente vídeos e muito mais.</p>
        <div className={styles.loginOptions}>
          {LOGIN_OPTIONS.map((option, index) => <span key={option.label} className={`${styles.loginOption} ${step === 1 && index === TAPPED_OPTION ? styles.loginOptionPressed : ''}`}>
            <span className={styles.loginIcon}>{option.icon}</span>{option.label}
            {step === 1 && index === TAPPED_OPTION && <span className={styles.loginTap} />}
          </span>)}
        </div>
        {/* Depois do toque: o loading do TikTok (as duas bolas a trocar de lugar). */}
        <div className={`${styles.tiktokLoading} ${step === 2 ? styles.tiktokLoadingOn : ''}`}><i /><i /></div>
      </div>
    </div>
  </div>
}

/** O # do dia de hoje, no formato das lives (#12/12). Calculado no browser, para ser a data local de quem lê. */
function useTodayTag() {
  const [tag, setTag] = useState('')
  useEffect(() => {
    const now = new Date()
    setTag(liveTagFor(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`))
  }, [])
  return tag
}
function TodayTag() {
  return <>{useTodayTag() || '#'}</>
}

/* 3. O # da live na descrição: um clip verdadeiro da página (o mais visto com imagem), como no TikTok. A imagem aproxima-se
   da descrição, onde já está o # do dia da live desse clip. Sem clips, um fundo neutro e a data de hoje. */
const TAG_TIMELINE = [1800, 3000] // inteiro · perto do # (o zoom leva 1s em cada sentido)
const TAG_ZOOM = 3.2
function HashtagClipDemo({ clip, tag: fixedTag }: { clip?: LiveClip | null; tag?: string }) {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>()
  const [phase, setPhase] = useState(0)
  const [imageFailed, setImageFailed] = useState(false)
  const today = useTodayTag()
  const tag = fixedTag ?? today
  // A descrição do clip sem os # de data nem o # mostrado (que aparece no fim, em destaque).
  const caption = (clip?.title ?? 'isto foi demasiado 😭').replace(/#\d{1,2}[/\-._]\d{1,2}(?!\d)/g, '')
    .split(/\s+/).filter(word => !tag || word.toLowerCase() !== tag.toLowerCase()).join(' ').trim()
  useEffect(() => {
    if (!inView || reduced) return
    const id = setTimeout(() => setPhase(value => (value + 1) % TAG_TIMELINE.length), TAG_TIMELINE[phase])
    return () => clearTimeout(id)
  }, [inView, reduced, phase])
  // Centro do # dentro do clip (sem zoom), para a imagem se aproximar dele.
  const box = useRef<HTMLDivElement>(null)
  const tagRef = useRef<HTMLElement>(null)
  const [target, setTarget] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const tagEl = tagRef.current
      if (!tagEl) return
      const zoomEl = tagEl.offsetParent as HTMLElement | null
      setTarget({ x: tagEl.offsetLeft + (zoomEl?.offsetLeft ?? 0) + tagEl.offsetWidth / 2, y: tagEl.offsetTop + (zoomEl?.offsetTop ?? 0) + tagEl.offsetHeight / 2, w: el.clientWidth, h: el.clientHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [tag])
  const zoomed = phase === 1 && target
  // O # fica o mais ao centro possível sem a imagem sair do quadrado (o # está perto do fundo).
  const clamp = (value: number, size: number) => Math.min(0, Math.max(size - size * TAG_ZOOM, value))
  const transform = zoomed ? `translate(${clamp(target.w / 2 - target.x * TAG_ZOOM, target.w)}px, ${clamp(target.h / 2 - target.y * TAG_ZOOM, target.h)}px) scale(${TAG_ZOOM})` : 'none'
  return <div ref={(node) => { ref.current = node; box.current = node }} className={styles.clip} aria-hidden="true">
    <div className={styles.clipZoom} style={{ transform }}>
      {clip?.thumbnail && !imageFailed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={clip.thumbnail} alt="" className={styles.clipVideo} onError={() => setImageFailed(true)} />
        : <span className={styles.clipVideo} />}
      <span className={styles.clipShade} />
      <div className={styles.clipRail}>
        {clip?.avatar
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={clip.avatar} alt="" className={styles.clipAvatar} /> : <span className={styles.clipAvatar} />}
        <span><TikTokHeart size={20} /><small>{clip ? compactNumber(clip.likes) : 'Gosto'}</small></span>
        <span><MessageCircle size={20} fill="#fff" strokeWidth={0} /><small>{clip ? compactNumber(clip.comments) : 'Comentar'}</small></span>
        <span><TikTokShare size={20} /><small>{clip?.shares != null ? compactNumber(clip.shares) : 'Partilhar'}</small></span>
      </div>
      <div className={styles.clipCaption}>
        <strong>@{clip?.author ?? 'a.tua.conta'}</strong>
        <p><span className={styles.clipText}>{caption}</span> <b ref={tagRef}>{tag}</b></p>
      </div>
      <span className={styles.clipProgress} />
    </div>
  </div>
}

/* 5. A tabela mexe-se sozinha: o teu clip ganha views e sobe. */
/** Passo da subida (0 = abaixo de todos … 5 = 1.º lugar); fica no 1.º um pouco e recomeça. */
const CLIMB_TIMELINE = [1600, 1200, 1200, 1200, 1200, 2600]
function ClimbDemo({ renderClimb }: { renderClimb: (step: number) => ReactNode }) {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!inView) return
    if (reduced) { setStep(CLIMB_TIMELINE.length - 1); return }
    const id = setTimeout(() => setStep(value => (value + 1) % CLIMB_TIMELINE.length), CLIMB_TIMELINE[step])
    return () => clearTimeout(id)
  }, [inView, reduced, step])
  return <div ref={ref} className={styles.climbDemo}>{renderClimb(step)}</div>
}

export function RulesPage({ slug, clips = [], renderPreview, renderClimb, prizeBox, title, className, children }: Props) {
  return <section className={className} aria-labelledby="rules-title">
    {title}
    {/* Grelha de 3 colunas: 2+1, depois três estreitos, depois 2+1. */}
    <ol className={styles.grid}>
      {/* Só a janela: mostra sozinha o que é entrar com o TikTok. */}
      <Block wide bare demo={<JoinDemo slug={slug} renderPreview={renderPreview} />} />
      <Block phone lead="Faz login no TikTok." demo={<OneAccountDemo />}>
        Depois de carregares em “Participar”, vais ser levado para o login do TikTok.
      </Block>
      <Block plain lead={<>Associa o clip à live de hoje com <TodayTag /></>} demo={<HashtagClipDemo clip={clips[0]} />}>
        (opcional)
      </Block>
      {slug && <Block plain lead={<>Torna o clip elegível com #{slug}</>} demo={<HashtagClipDemo clip={clips[1] ?? clips[0]} tag={`#${slug}`} />}>
        (obrigatório)
      </Block>}
      <Block plain lead="Sobe na classificação." demo={<ClimbDemo renderClimb={renderClimb} />}>
        Mais views no mês, mais sobes.
      </Block>
      <Block full plain demo={<div className={styles.prizeBox}>{prizeBox}</div>} />
    </ol>
    {children}
  </section>
}
