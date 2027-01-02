'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Gift } from 'lucide-react'
import { TikTokFollow, TikTokHeart, TikTokPlay, TikTokShare } from './tiktok-stat-icons'
import type { ClipperRow, VideoRow } from '@/lib/db/board'
import { compactNumber, money } from '@/lib/format'
import { ALL_TIME, WEEK_PERIOD } from '@/lib/period'
import { SettingsDrawer } from '@/components/dashboard/settings-drawer'
import { cachedClipperDetails, loadClipperDetails, loadClipperVideos, type ClipOrder, type ClipperDetails } from './clipper-details-cache'
import styles from './clipper-dialog.module.css'
import { clipAfter, TikTokPlayer } from './tiktok-player'
import { ClipCard } from '@/components/lives/clip-card'
import liveStyles from '@/components/lives/live-clips.module.css'
import { DiscordIcon, TikTokIcon } from '@/components/ui/discord-icon'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'

/** Uma lista de clips já carregada: `next` é quantos já vieram do servidor (para pedir os 60 seguintes). */
type ClipList = { videos: VideoRow[]; next: number; hasMore: boolean; loading: boolean; failed: boolean }
const uniqueVideos = (videos: VideoRow[]) => [...new Map(videos.map(video => [video.id, video])).values()]

/** Gerir os clips (dono e administrador). `removed`: os que foram eliminados agora; `version` muda a cada clip eliminado. */
export type ClipModeration = { removed: ReadonlySet<string>; version: number; /** Demonstração: nada vai ao servidor. */ local: boolean; onRemove: (video: VideoRow) => void }

/** Perfil do clipper, no mesmo painel lateral do "Participar". */
export function ClipperDialog({ clipper, slug, periodKey, onClose, onBan, moderation }: { clipper: ClipperRow; slug: string; periodKey: string; onClose: () => void; /** Só para o dono: abre o pop-up para banir este clipper. */ onBan?: () => void; moderation?: ClipModeration }) {
  const [details, setDetails] = useState<ClipperDetails | null>(() => cachedClipperDetails(slug, clipper.participantId, periodKey))
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [selectedVideo, setSelectedVideo] = useState<VideoRow | null>(null)
  const [order, setOrder] = useState<ClipOrder>('views')
  // A primeira página por visualizações vem com os detalhes; o resto (e os recentes) pede-se 60 de cada vez.
  const [lists, setLists] = useState<Partial<Record<ClipOrder, ClipList>>>({})
  const sentinel = useRef<HTMLDivElement>(null)

  const fresh = moderation != null && !moderation.local
  const version = moderation?.version ?? 0
  const removed = moderation?.removed

  // Depois de eliminar um clip, sai das listas já carregadas e a posição seguinte recua um lugar (no servidor também já lá não está).
  const [listsVersion, setListsVersion] = useState(version)
  if (listsVersion !== version) { 
    setListsVersion(version)
    setLists(previous => {
      const pruned: typeof previous = {}
      for (const key of ['views', 'recent'] as const) {
        const current = previous[key]
        if (!current) continue
        const videos = current.videos.filter(video => !removed?.has(video.id))
        // Sem clips, volta a pedir a lista desde o início.
        if (videos.length) pruned[key] = { ...current, videos, next: Math.max(0, current.next - (current.videos.length - videos.length)), loading: false }
      }
      return pruned
    })
  }
  const latestVersion = useRef(version)
  useEffect(() => { latestVersion.current = version }, [version])

  useEffect(() => {
    let active = true
    loadClipperDetails(slug, clipper.participantId, periodKey, fresh).then(result => {
      if (active) setDetails(result)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [slug, clipper.participantId, periodKey, attempt, fresh, version])

  const row = details?.clipper ?? clipper
  const firstViews = useMemo<ClipList | undefined>(() => details
    ? { videos: details.videos, next: details.videos.length, hasMore: details.hasMore ?? false, loading: false, failed: false } : undefined, [details])
  const list = order === 'views' ? lists.views ?? firstViews : lists.recent
  const videos = useMemo(() => (list?.videos ?? []).filter(video => !removed?.has(video.id)), [list, removed])
  // O #1 é sempre o clip com mais views, seja qual for a ordem escolhida.
  const topId = useMemo(() => (details?.videos ?? []).filter(video => !removed?.has(video.id)).reduce<VideoRow | null>((best, video) => !best || video.latest_views > best.latest_views ? video : best, null)?.id, [details, removed])

  const loadMore = useCallback(() => {
    if (!details) return
    const current = order === 'views' ? lists.views ?? firstViews : lists.recent
    if (current && (current.loading || (!current.hasMore && !current.failed))) return
    const base: ClipList = { videos: current?.videos ?? [], next: current?.next ?? 0, hasMore: true, loading: true, failed: false }
    setLists(previous => ({ ...previous, [order]: base }))
    // Uma resposta pedida antes de um clip ser eliminado já não serve: as posições mudaram.
    const requested = version
    const save = (update: (previous: Partial<Record<ClipOrder, ClipList>>) => Partial<Record<ClipOrder, ClipList>>) => { if (latestVersion.current === requested) setLists(update) }
    loadClipperVideos(slug, clipper.participantId, periodKey, order, base.next, fresh)
      .then(page => save(previous => ({ ...previous, [order]: {
        videos: uniqueVideos([...base.videos, ...page.videos]), next: base.next + page.videos.length, hasMore: page.hasMore, loading: false, failed: false } })))
      .catch(() => save(previous => ({ ...previous, [order]: { ...base, loading: false, failed: true } })))
  }, [details, order, lists, firstViews, slug, clipper.participantId, periodKey, fresh, version])

  // "Recentes" escolhido pela primeira vez: pede os 60 mais recentes.
  useEffect(() => { if (details && order === 'recent' && !lists.recent) loadMore() }, [details, order, lists.recent, loadMore])

  // Ao chegar ao fim da lista, carrega os 60 seguintes.
  useEffect(() => {
    const element = sentinel.current
    if (!element || !list?.hasMore || list.loading || list.failed) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) loadMore() }, { rootMargin: '600px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [list, loadMore])
  // Eliminado: passa ao clip seguinte (ou ao anterior, se era o último). Sem mais nenhum, o vídeo fecha.
  if (selectedVideo && removed?.has(selectedVideo.id)) setSelectedVideo(clipAfter(list?.videos ?? [], selectedVideo.id, removed))
  const selectedIndex = selectedVideo ? videos.findIndex(video => video.id === selectedVideo.id) : -1
  return <SettingsDrawer title={row.displayName} closeLabel="Fechar perfil" onClose={onClose}>
    {/* Igual ao topo da "Conta" do clipper: foto, TikTok e, por baixo, o Discord (sem o email, que é privado). */}
    <section aria-label="Perfil" className="-mt-4 mb-6 flex flex-wrap items-center gap-6">
      <Avatar src={avatarFailed ? null : row.avatarUrl} name={row.displayName} size="lg" className="rounded-sm border-0" onError={() => setAvatarFailed(true)} />
      <dl className="min-w-0 flex-1 space-y-1 text-sm">
        <dt className="sr-only">TikTok</dt>
        <dd className="flex items-center gap-1.5 break-all"><TikTokIcon className="shrink-0" />{row.username
          ? <a href={`https://www.tiktok.com/@${encodeURIComponent(row.username)}`} target="_blank" rel="noreferrer" className="hover:underline underline-offset-4">@{row.username}</a>
          : row.displayName}</dd>
        {details?.discord && <>
          <dt className="sr-only">Discord</dt>
          <dd className="flex items-center gap-1.5 break-all"><DiscordIcon className="shrink-0 text-[#5865f2]" />{details.discord}</dd>
        </>}
      </dl>
    </section>
    {onBan && <Button type="button" variant="danger" className="mb-6 w-full border-0 bg-danger/10 hover:bg-danger/20" onClick={onBan}>Banir</Button>}
    <div className={styles.drawerStats}>
      {[{ label: periodKey === ALL_TIME ? 'Views Totais' : periodKey === WEEK_PERIOD ? 'Views na Semana' : 'Views no Mês', value: compactNumber(row.totalViews), icon: TikTokPlay },
        { label: 'Vídeos', value: row.videoCount, icon: TikTokShare },
        { label: 'Seguidores', value: row.followerCount == null ? '—' : compactNumber(row.followerCount), icon: TikTokFollow },
        { label: 'Likes', value: compactNumber(row.totalLikes), icon: TikTokHeart },
        { label: 'Ganhos', value: !details ? '…' : details.earningsCents == null ? '—' : money(details.earningsCents), icon: Gift, featured: true }].map(stat => <div key={stat.label} className={`${styles.stat} ${stat.featured ? styles.featured : ''}`}><span><stat.icon size={14} />{stat.label}</span><strong>{stat.value}</strong></div>)}
    </div>
    <div aria-busy={!details && !error}>
      <div className={styles.listHeader}><h3>Clips{details ? ` (${Math.max(row.videoCount, videos.length)})` : ''}</h3>
        <div className={styles.sort} role="group" aria-label="Ordenar clips">
          {([{ value: 'views', label: 'Visualizações' }, { value: 'recent', label: 'Recentes' }] as const).map(item =>
            <button type="button" key={item.value} aria-pressed={order === item.value} onClick={() => setOrder(item.value)}>{item.label}</button>)}
        </div>
      </div>
      {error ? <div className={styles.empty} role="alert">Não foi possível carregar os clips.<button onClick={() => { setError(false); setAttempt(value => value + 1) }}>Tentar novamente</button></div> : !details || (!list?.videos.length && list?.loading !== false && !list?.failed) ? <p className={styles.empty} role="status">A carregar clips...</p> : list?.failed && !videos.length ? <div className={styles.empty} role="alert">Não foi possível carregar os clips.<button onClick={loadMore}>Tentar novamente</button></div> : videos.length === 0 ? <p className={styles.empty}>Nenhum vídeo rastreado para esta conta neste período.</p> :
        // Os mesmos cartões verticais do "Absolute Cinema".
        <div className={`${liveStyles.panel} ${styles.clipsPanel}`}><div className={liveStyles.grid}>{videos.map(video => <ClipCard key={video.id} top={video.id === topId}
          onPlay={() => setSelectedVideo(video)}
          clip={{ id: video.id, providerVideoId: video.provider_video_id, liveDate: '', title: video.caption ?? 'Clip sem título', thumbnail: video.thumbnail_url,
            author: row.username ?? '', authorName: row.displayName, avatar: avatarFailed ? null : row.avatarUrl, publishedAt: video.published_at,
            views: video.latest_views, likes: video.latest_likes, comments: video.latest_comments, shares: video.latest_shares, url: video.url }} />)}</div>
          <div ref={sentinel} aria-hidden={!list?.loading && !list?.failed}>
            {list?.loading ? <p className={styles.empty} role="status">A carregar mais clips...</p>
              : list?.failed ? <div className={styles.empty} role="alert">Não foi possível carregar mais clips.<button onClick={loadMore}>Tentar novamente</button></div> : null}
          </div></div>}
    </div>
    {selectedVideo && <TikTokPlayer docked video={{ provider_video_id: selectedVideo.provider_video_id, url: selectedVideo.url, caption: selectedVideo.caption, poster: selectedVideo.thumbnail_url }} onRemove={moderation && (() => moderation.onRemove(selectedVideo))} onClose={() => setSelectedVideo(null)}
      onPrevious={selectedIndex > 0 ? () => setSelectedVideo(videos[selectedIndex - 1]) : undefined}
      onNext={selectedIndex >= 0 && selectedIndex < videos.length - 1 ? () => setSelectedVideo(videos[selectedIndex + 1]) : undefined} />}
  </SettingsDrawer>
}

