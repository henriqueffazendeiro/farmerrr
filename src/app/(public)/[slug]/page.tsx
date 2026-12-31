import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { StreamerLeaderboard } from '@/components/leaderboard/streamer-leaderboard'
import { getClippers, getCreatorOf, getLeaderboardBySlug, getLeaderboardTotals, getRewards, getVideos, getWeek, isDemoLeaderboard, sandboxLives, sandboxPaidMonths } from '@/lib/leaderboards/public-data'
import { PREVIEW_MEMBER_SLUGS, SANDBOX_MANUAL_CLIPS, SANDBOX_SLUG } from '@/lib/leaderboards/demo'
import { liveDateFor, type LiveClip } from '@/components/lives/live-clips'
import { withPerformance } from '@/components/lives/scale'
import { ALL_TIME, availablePeriods, currentPeriodEnd, currentPeriodKey, upcomingStart, WEEK_PERIOD } from '@/lib/period'
import { getCreatorLives, getCreatorPlatform } from '@/lib/streams/data'
import { getCurrentUser } from '@/lib/supabase/server'
import { SettingsContent } from '@/components/dashboard/settings-content'
import { joinFormProps } from '@/components/leaderboard/join-content'
import { PageReady } from '@/components/dashboard/page-ready'
import { creatorIsMember } from '@/lib/billing/stripe'
import { feeFreePeriod } from '@/lib/prizes/fees'
import { duePrize, paidPrizeMonths, upcomingPrize } from '@/lib/prizes/payments'
import { StreamerPaidView } from '@/components/prizes/streamer-paid'
import { ClipperSettingsView, clipperSettingsData } from '@/components/clipper/clipper-settings'
import { ClipperPrizesView, ClipperWithdrawButton, prizeNotices } from '@/components/prizes/clipper-prizes'
import { streamerPrizeNotices } from '@/components/prizes/streamer-prizes'
import { withdrawPrizesAction } from '@/lib/prizes/actions'
import { money } from '@/lib/format'
import { BannedPopup } from '@/components/clipper/banned-popup'

export const revalidate = 60

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ periodo?: string; criada?: string; entrou?: string; premios?: string; valor?: string; embed?: string; visao?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const lb = await getLeaderboardBySlug(slug)
  if (!lb) return { title: 'Competição não encontrada' }
  return { title: { absolute: lb.name },
    ...(isDemoLeaderboard(lb.id) ? { robots: { index: false, follow: false } } : {}) }
}

/** Totais somados dos vídeos, quando ainda não há ranking (a competição não começou). */
function videoTotals(videos: Awaited<ReturnType<typeof getVideos>>) {
  const total_views = videos.reduce((sum, video) => sum + video.latest_views, 0)
  return { total_views, total_clips: videos.length, active_clippers: new Set(videos.map(video => video.participantId)).size,
    total_likes: videos.reduce((sum, video) => sum + video.latest_likes, 0), avg_views: videos.length ? Math.round(total_views / videos.length) : 0 }
}

export default async function PublicLeaderboardPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { periodo, criada, entrou, premios, valor, embed, visao } = await searchParams
  const leaderboard = await getLeaderboardBySlug(slug)
  if (!leaderboard) notFound()
  const periods = availablePeriods(leaderboard)
  const periodKey = periodo && (periodo === WEEK_PERIOD || periods.includes(periodo)) ? periodo : periods[0]
  const demo = isDemoLeaderboard(leaderboard.id)
  // Página de demonstração aberta a todos: sem dono, sem conta de clipper, sem pagamentos. Cada visitante vê-a como o streamer.
  const demoPage = leaderboard.slug === SANDBOX_SLUG
  // Pré-visualização para mostrar a um streamer (?visao=streamer): a página dele vista como dono, travada como a demo,
  // mas sem nada inventado (lives e meses pagos são os reais).
  const ownerPreview = PREVIEW_MEMBER_SLUGS.includes(leaderboard.slug) && visao === 'streamer'
  const sandbox = demoPage || ownerPreview
  const creatorPromise = getCreatorOf(leaderboard)
  const userPromise = demo || sandbox ? Promise.resolve(null) : getCurrentUser()
  // As definições começam a carregar assim que se sabe que é o dono,
  // em vez de esperarem pelo resto dos dados da página.
  // Dono de volta de uma entrega: se correu bem, basta o retângulo desaparecer (ou passar a "Pagamento em processamento").
  // Se houve um problema (erro, pagamento repetido…), as definições abrem com o aviso nos Prémios.
  const ownerNotice = premios && !['pago', 'entregue', 'processando'].includes(premios) && streamerPrizeNotices[premios] ? premios : undefined
  // Na demo, as definições são as normais (as ações ficam travadas no browser); os pagamentos ficam de fora (ver prizePromise).
  const settingsPromise = sandbox ? SettingsContent({ id: leaderboard.id, demo: true, signOut: false }) : Promise.all([creatorPromise, userPromise]).then(([creator, user]) =>
    user && creator && user.id === creator.owner_id ? SettingsContent({ id: leaderboard.id, premios: ownerNotice, signOut: false }) : undefined)
  // Um clipper que já participa vê as suas definições em vez do "Participar".
  const clipperPromise = demo || sandbox ? Promise.resolve(null) : settingsPromise.then(settings => settings !== undefined ? null
    : clipperSettingsData(slug).catch(error => { console.error('[clipper settings]', error instanceof Error ? error.message : error); return null }))
  // Só o dono vê o "Entregar prémios" quando o mês fecha.
  // Também os prémios do mês a decorrer, para o retângulo aparecer logo quando o contador chega a zero.
  const prizePromise = settingsPromise.then(settings => settings === undefined || sandbox ? [null, null] as const
    : Promise.all([duePrize(leaderboard), upcomingPrize(leaderboard)])
      .catch(error => { console.error('[prize due]', error instanceof Error ? error.message : error); return [null, null] as const }))
  // Carrega todos os períodos (mês atual, "de sempre" e esta semana) em paralelo,
  // para o cliente trocar de separador sem voltar ao servidor.
  // Antes de a competição começar, o ranking está a zero mas os cartões de cima mostram o que a comunidade já publicou.
  const openBoard = upcomingStart(leaderboard) ? { ...leaderboard, starts_at: new Date(0).toISOString() } : null
  const datasetsPromise = Promise.all([...periods.map(async period => {
    const [rows, periodTotals] = await Promise.all([getClippers(leaderboard.id, period),
      openBoard && period !== ALL_TIME ? getVideos(openBoard, { periodKey: period, limit: 5000, orderBy: 'date' }).then(videoTotals) : getLeaderboardTotals(leaderboard.id, period)])
    return [period, { clippers: rows.filter(c => c.status === 'active'), totals: periodTotals }] as const
  }), Promise.all([getWeek(leaderboard), openBoard ? getWeek(openBoard) : null]).then(([{ clippers, totals }, open]) => [WEEK_PERIOD, { clippers, totals: open?.totals ?? totals }] as const)]).then(entries => Object.fromEntries(entries))
  // Clips reais para o mural: os mais vistos de cada período (sem repetidos).
  // Para as lives vêm, à parte, todos os clips publicados desde a primeira live (ver liveDateFor): escolhidos por data e não
  // por views, senão os clips acabados de publicar (ainda com poucas views) ficavam de fora da última live.
  const livesPromise = demo || demoPage ? Promise.resolve([]) : getCreatorLives(leaderboard.creator_id, leaderboard.timezone)
  const liveVideosPromise = demo ? Promise.resolve([]) : livesPromise.then(lives => demoPage || lives.length
    ? getVideos(leaderboard, { periodKey: ALL_TIME, since: lives[0]?.startedAt, limit: 5000, orderBy: 'date' }) : [])
  const videosPromise = demo ? Promise.resolve({ wall: [], all: [] }) : Promise.all([...periods.map(period =>
    getVideos(leaderboard, { periodKey: period, limit: 60, orderBy: 'views' })), liveVideosPromise])
    .then(lists => {
      // Fica a versão do primeiro período (o mês): na demo, o mês inventado traz datas e hashtags próprias.
      const unique = new Map<string, typeof lists[number][number]>()
      for (const video of lists.flat()) if (!unique.has(video.id)) unique.set(video.id, video)
      const all = [...unique.values()].sort((a, b) => b.latest_views - a.latest_views)
      const wall = new Set(lists.slice(0, periods.length).flat().map(video => video.id))
      return { wall: all.filter(video => wall.has(video.id)), all }
    })
  // Membro: sem a taxa do farmerrr (muda o valor que cada lugar recebe).
  const memberPromise = demo || sandbox ? Promise.resolve(false) : creatorIsMember(leaderboard.creator_id)
  const [creator, datasets, rewards, storedLives, settingsContent, videos, member, [prizeDue, prizeNext], clipperData, connectedPlatform] = await Promise.all([
    creatorPromise, datasetsPromise, getRewards(leaderboard),
    livesPromise,
    settingsPromise, videosPromise, memberPromise, prizePromise, clipperPromise,
    demo ? Promise.resolve(null) : getCreatorPlatform(leaderboard.creator_id),
  ])
  const isOwner = sandbox || settingsContent !== undefined
  const { clippers, totals } = datasets[periodKey]
  const avatars = new Map(Object.values(datasets).flatMap(set => set.clippers).map(row => [row.participantId, row.avatarUrl]))
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: leaderboard.timezone || 'Europe/Lisbon' })
  const baseLives = demoPage ? sandboxLives(leaderboard) : storedLives
  const toClip = (video: typeof videos.all[number]): LiveClip => {
    const publishedAt = localDate.format(new Date(video.published_at))
    return {
      providerVideoId: video.provider_video_id,
      id: video.id, liveDate: liveDateFor({ caption: video.caption, publishedAt: video.published_at, publishedOn: publishedAt }, baseLives), title: video.caption ?? 'Clip sem título', thumbnail: video.thumbnail_url,
      author: video.username ?? '', authorName: video.clipperName,
      avatar: video.participantId ? avatars.get(video.participantId) ?? null : null,
      publishedAt,
      views: video.latest_views, likes: video.latest_likes, comments: video.latest_comments, shares: video.latest_shares, url: video.url,
    }
  }
  const clips = videos.wall.map(toClip)
  // Cada live fica com os clips que têm o #dia dela e com os publicados até à live seguinte; o desempenho desses clips face às outras lives entra na nota.
  const byLiveDate = new Map<string, LiveClip[]>()
  for (const clip of videos.all.map(toClip)) {
    if (clip.liveDate) byLiveDate.set(clip.liveDate, [...byLiveDate.get(clip.liveDate) ?? [], clip])
  }
  // Demo: lives inventadas até ontem, já com a nota feita.
  const lives = (demoPage ? baseLives : withPerformance(baseLives, live => byLiveDate.get(live.date) ?? [])).map(live => {
    const tagged = byLiveDate.get(live.date) ?? []
    return { ...live, clips: tagged.slice(0, 60), clipCount: tagged.length }
  })
  // Clipper de volta de um levantamento: "enviado" abre o pop-up de parabéns; os outros avisos abrem as definições.
  const withdrawn = clipperData && premios === 'enviado'
  const withdrawnCents = Number(valor)
  const clipperNotice = clipperData && premios && premios !== 'enviado' && prizeNotices[premios] ? premios : undefined
  // Vencedor com prémio pago pelo site e ainda por levantar: pop-up com o botão "Levantar" (até levantar ou fechar).
  // Só os prémios desta competição (os ganhos de cada streamer nunca se misturam).
  const available = (clipperData?.prizes ?? []).filter(prize => prize.status === 'available')
  const availableCents = available.reduce((sum, prize) => sum + prize.amount_cents, 0)
  // Clipper banido: só vê o pop-up "Banido" (não se fecha), sem a Conta nem os outros pop-ups.
  const banned = clipperData?.banned ?? null
  // Sessão iniciada (streamer/conta do site, ou clipper desta competição). Sem sessão, o cabeçalho não mostra os ícones.
  const signedIn = sandbox || clipperData != null || (await userPromise) != null
  // Painel "Pagos" do streamer (ícone de dinheiro): os meses de prémios já pagos ou entregues.
  // Demo: um histórico inventado, com os clippers da própria demo.
  const paidMonths = demoPage ? sandboxPaidMonths(Object.values(datasets).flatMap(set => set.clippers), leaderboard.timezone || 'Europe/Lisbon')
    : isOwner ? await paidPrizeMonths(leaderboard.id)
    .catch(error => { console.error('[paid prizes]', error instanceof Error ? error.message : error); return [] }) : []
  // Painel "Ganhos" do clipper (ícone de dinheiro), separado da Conta.
  const clipperEarnings = clipperData?.prizes && !banned ? <div>
    {clipperNotice && <p role="status" className="mb-3 text-sm">{prizeNotices[clipperNotice]}</p>}
    <ClipperPrizesView prizes={clipperData.prizes} account={clipperData.payoutAccount} slug={slug} withdraw={false} />
  </div> : undefined
  const showPrizeReady = !banned && availableCents > 0 && !premios && entrou !== '1'
  return <><StreamerLeaderboard leaderboard={leaderboard} creator={creator} datasets={datasets} join={joinFormProps(leaderboard)} member={member || feeFreePeriod(currentPeriodKey(leaderboard))}
    isOwner={isOwner} settingsContent={settingsContent} prizeDue={prizeDue} prizeNext={prizeNext} clockTarget={upcomingStart(leaderboard) ?? currentPeriodEnd(leaderboard)} notStarted={upcomingStart(leaderboard) != null}
    clipperSettings={clipperData && !banned ? <ClipperSettingsView data={clipperData} showPrizes={false} showSignOut={false} /> : undefined}
    embedded={embed === '1'} signedIn={signedIn} verified={member || sandbox || PREVIEW_MEMBER_SLUGS.includes(leaderboard.slug)} clipperParticipantId={clipperData?.participantId}
    paidContent={isOwner ? <StreamerPaidView months={paidMonths} /> : undefined}
    earningsContent={clipperEarnings}
    withdrawContent={clipperData?.prizes && !banned ? <ClipperWithdrawButton prizes={clipperData.prizes} account={clipperData.payoutAccount} slug={slug} /> : undefined} earningsOpen={clipperEarnings != null && clipperNotice != null}
    settingsOpen={isOwner && ownerNotice != null}
    clippers={clippers} totals={totals} rewards={rewards}
    periods={periods} periodKey={periodKey}
    sandbox={sandbox} manualClips={demoPage ? SANDBOX_MANUAL_CLIPS : undefined} demo={isDemoLeaderboard(leaderboard.id)} lives={lives} clips={clips} isLive={lives.some(live => live.isLive)}
    platform={lives.find(live => live.isLive)?.platform ?? connectedPlatform ?? lives[0]?.platform} />
    {isOwner && criada === '1' && <PageReady />}
    {isOwner && premios === 'pago' && <PageReady param="premios" title="Prémios pagos" celebration="money"
      image="https://cdn.7tv.app/emote/01HRBKB9T000072EX513ZQ4552/4x.png"
      description="Os vencedores já podem levantar os prémios para o IBAN." action="Fechar" />}
    {/* Pagamento manual ("Marcar como pago"): o mesmo pop-up, para não passar a seco. */}
    {isOwner && premios === 'entregue' && <PageReady param="premios" title="Prémios pagos" celebration="money"
      image="https://cdn.7tv.app/emote/01HRBKB9T000072EX513ZQ4552/4x.png"
      description="Os prémios ficaram registados como entregues. Um novo mês já começou: boa sorte aos teus clippers!" action="Fechar" />}
    {banned && <BannedPopup slug={leaderboard.slug} reason={banned.reason} />}
    {clipperData && !banned && entrou === '1' && <PageReady param="entrou" title="Inscrição feita"
      hashtags={{ slug: leaderboard.slug }}
      action="Ver competição" />}
    {withdrawn && !banned && <PageReady param={['premios', 'valor']} title="Prémio levantado" celebration="money"
      image="https://cdn.7tv.app/emote/01HRBKB9T000072EX513ZQ4552/4x.png"
      description={`Parabéns! ${Number.isFinite(withdrawnCents) && withdrawnCents > 0 ? money(withdrawnCents) : 'O prémio'} a caminho do IBAN. O dinheiro chega em poucos dias úteis.`}
      action="Fechar" />}
    {showPrizeReady && <PageReady param={[]} title="Prémio disponível" celebration="money"
      image="https://cdn.7tv.app/emote/01JV0DYKQZ8F4FJ7GPMM8RJP35/4x.gif"
      description={`Parabéns! ${money(availableCents)} prontos a levantar para o IBAN.`}
      action={`Levantar ${money(availableCents)}`}
      submit={{ action: withdrawPrizesAction, fields: { slug: leaderboard.slug }, pendingLabel: 'A abrir…' }}
      dismissKey={`prize-ready:${available.map(prize => prize.id).sort().join(',')}`} />}
  </>
}
