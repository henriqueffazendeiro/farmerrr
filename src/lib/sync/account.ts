import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, SocialAccount, SyncJobKind, Video } from '@/lib/db/types'
import type { ProviderAccount, ProviderVideo, SocialProvider } from '@/lib/providers/types'
import { ProviderError } from '@/lib/providers/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { getProvider, isMockMode } from '@/lib/providers/registry'
import { markNeedsReauth, usableTokens } from '@/lib/sync/tokens'
import { persistThumbnail } from '@/lib/sync/thumbnails'
import { tiktokProvider } from '@/lib/providers/tiktok'
import { recomputeHistory } from '@/lib/sync/history'
import { reviewAutoExclusions, verifyNewVideos } from '@/lib/verification/verify'

type Admin = SupabaseClient<Database>

const MAX_DISCOVER_PAGES = 3
const MAX_REFRESH_VIDEOS = 100

export type SyncResult = {
  discovered: number
  refreshed: number
  removed: number
}

// ─── Cadência ────────────────────────────────────────────────────────────

const HOUR = 3_600_000

/**
 * Leitura completa do catálogo de cada conta: de 6 em 6 horas. Entre leituras
 * basta ver os clips mais recentes. É a leitura completa que atualiza os
 * antigos e que apanha os que voltaram a ficar públicos.
 */
export const FULL_PASS_MS = 6 * HOUR

/** Os clips recentes e os do mês contam para os prémios: de hora a hora. */
const RECENT_REFRESH_MS = 1 * HOUR
/** Rede de segurança: só sobra o que a leitura completa não devolveu. */
const OLD_REFRESH_MS = 7 * HOUR

/** Colunas necessárias para comparar e voltar a gravar um vídeo. */
const VIDEO_COLUMNS = 'id,social_account_id,provider,provider_video_id,published_at,url,caption,latest_views,latest_likes,latest_comments,latest_shares,is_deleted' as const

type KnownVideo = Pick<Video, 'id' | 'social_account_id' | 'provider' | 'provider_video_id' | 'published_at' | 'url' | 'caption'
  | 'latest_views' | 'latest_likes' | 'latest_comments' | 'latest_shares' | 'is_deleted'>

/**
 * Filtro (PostgREST) dos vídeos cujas métricas já devem ser lidas outra vez.
 * O início do mês leva um dia de margem para cobrir qualquer fuso horário.
 */
export function dueVideosFilter(now = Date.now()): string {
  const date = new Date(now)
  const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - 24 * HOUR
  const recent = new Date(Math.min(monthStart, now - 48 * HOUR)).toISOString()
  return [
    'metrics_updated_at.is.null',
    `metrics_updated_at.lt.${new Date(now - OLD_REFRESH_MS).toISOString()}`,
    `and(published_at.gte.${recent},metrics_updated_at.lt.${new Date(now - RECENT_REFRESH_MS).toISOString()})`,
  ].join(',')
}

/**
 * Está na altura de ler o catálogo todo? O dia divide-se em blocos de 6 horas,
 * desfasados por conta para não caírem todas ao mesmo tempo; lê-se uma vez por
 * bloco. `last_discovered_at` só avança quando uma leitura chega ao fim.
 */
export function needsFullPass(accountId: string, lastDiscoveredAt: string | null, now = Date.now()): boolean {
  if (!lastDiscoveredAt) return true
  let hash = 0
  for (const char of accountId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const offset = hash % FULL_PASS_MS
  const slot = (time: number) => Math.floor((time + offset) / FULL_PASS_MS)
  return slot(now) !== slot(new Date(lastDiscoveredAt).getTime())
}

// ─── Escrita ─────────────────────────────────────────────────────────────

async function recordMetrics(
  admin: Admin,
  rows: { videoId: string; video: ProviderVideo }[],
): Promise<void> {
  if (rows.length === 0) return

  const { error } = await admin.from('video_metrics').insert(
    rows.map(({ videoId, video }) => ({
      video_id: videoId,
      views: video.views,
      likes: video.likes,
      comments: video.comments,
      shares: video.shares,
    })),
  )
  if (error) throw error
}

async function insertNewVideos(
  admin: Admin,
  account: SocialAccount,
  incoming: ProviderVideo[],
): Promise<string[]> {
  if (incoming.length === 0) return []

  const rows = await Promise.all(
    incoming.map(async (video) => ({
      social_account_id: account.id,
      provider: account.provider,
      provider_video_id: video.providerVideoId,
      url: video.url,
      embed_link: video.embedLink,
      // A miniatura é copiada agora porque o link do TikTok expira (~6 h).
      thumbnail_url: await persistThumbnail(admin, video.providerVideoId, video.thumbnailUrl),
      caption: video.caption,
      duration_seconds: video.durationSeconds,
      published_at: video.publishedAt.toISOString(),
      latest_views: video.views,
      latest_likes: video.likes,
      latest_comments: video.comments,
      latest_shares: video.shares,
      metrics_updated_at: new Date().toISOString(),
    })),
  )

  const { data, error } = await admin
    .from('videos')
    .upsert(rows, { onConflict: 'provider,provider_video_id' })
    .select('id, provider_video_id')
  if (error) throw error

  const byProviderId = new Map((data ?? []).map((v) => [v.provider_video_id, v.id]))
  await recordMetrics(
    admin,
    incoming
      .filter((v) => byProviderId.has(v.providerVideoId))
      .map((v) => ({ videoId: byProviderId.get(v.providerVideoId)!, video: v })),
  )

  return (data ?? []).map((v) => v.id)
}

/** Grava as métricas lidas: numa só escrita o que mudou e noutra a hora da leitura do que ficou igual. */
async function updateMetrics(
  admin: Admin,
  known: Map<string, KnownVideo>,
  incoming: ProviderVideo[],
): Promise<number> {
  const now = new Date().toISOString()
  const changed: (KnownVideo & { metrics_updated_at: string })[] = []
  const unchanged: string[] = []
  const measured: { videoId: string; video: ProviderVideo }[] = []

  for (const video of incoming) {
    const existing = known.get(video.providerVideoId)
    if (!existing) continue

    const caption = video.caption ?? existing.caption
    const url = video.url ?? existing.url
    const metricsChanged = video.views !== existing.latest_views || video.likes !== existing.latest_likes
      || video.comments !== existing.latest_comments || video.shares !== existing.latest_shares

    if (metricsChanged) measured.push({ videoId: existing.id, video })
    if (!metricsChanged && !existing.is_deleted && caption === existing.caption && url === existing.url) {
      unchanged.push(existing.id)
      continue
    }
    changed.push({
      ...existing,
      latest_views: video.views,
      latest_likes: video.likes,
      latest_comments: video.comments,
      latest_shares: video.shares,
      metrics_updated_at: now,
      is_deleted: false,
      caption,
      url,
    })
  }

  if (changed.length > 0) {
    const { error } = await admin.from('videos').upsert(changed, { onConflict: 'id' })
    if (error) throw error
  }
  if (unchanged.length > 0) {
    const { error } = await admin.from('videos').update({ metrics_updated_at: now }).in('id', unchanged)
    if (error) throw error
  }

  // O histórico só precisa de um ponto quando os números mudam.
  await recordMetrics(admin, measured)
  return changed.length + unchanged.length
}

// ─── Operações ───────────────────────────────────────────────────────────

/** Os links das imagens do TikTok são assinados e mudam a cada pedido; a imagem é a mesma se o caminho for igual. */
function imagePath(url: string | null): string | null {
  if (!url) return null
  try { return new URL(url).pathname } catch { return url }
}

function profileIsCurrent(account: SocialAccount, info: ProviderAccount, now = Date.now()): boolean {
  // Pelo menos de hora a hora grava-se sempre: o link assinado da imagem expira.
  if (!account.stats_updated_at || now - new Date(account.stats_updated_at).getTime() >= HOUR) return false
  return account.username === info.username && account.display_name === info.displayName
    && account.profile_url === info.profileUrl && account.provider_union_id === info.unionId
    && account.follower_count === info.followerCount && account.following_count === info.followingCount
    && account.likes_count === info.likesCount && account.video_count === info.videoCount
    && imagePath(account.avatar_url) === imagePath(info.avatarUrl)
}

async function syncProfile(
  admin: Admin,
  provider: SocialProvider,
  account: SocialAccount,
  tokens: Awaited<ReturnType<typeof usableTokens>>,
): Promise<void> {
  const info = await provider.getAccount(tokens)
  if (profileIsCurrent(account, info)) return

  await admin
    .from('social_accounts')
    .update({
      username: info.username,
      display_name: info.displayName,
      avatar_url: info.avatarUrl,
      profile_url: info.profileUrl,
      follower_count: info.followerCount,
      following_count: info.followingCount,
      likes_count: info.likesCount,
      video_count: info.videoCount,
      stats_updated_at: new Date().toISOString(),
      provider_union_id: info.unionId,
    })
    .eq('id', account.id)

  // O nome que aparece no leaderboard segue o do TikTok enquanto o clipper
  // não escolher outro.
  if (info.displayName) {
    await admin
      .from('clipper_profiles')
      .update({ display_name: info.displayName, avatar_url: info.avatarUrl })
      .eq('id', account.clipper_profile_id)
  }
}

async function discover(
  admin: Admin,
  provider: SocialProvider,
  account: SocialAccount,
  tokens: Awaited<ReturnType<typeof usableTokens>>,
): Promise<{ discovered: number; refreshed: number; cursor: string | null; newIds: string[] }> {
  const collected: ProviderVideo[] = []
  let cursor: string | null = account.discovery_cursor ?? null
  const fullPass = cursor !== null || needsFullPass(account.id, account.last_discovered_at)
  let lastPage: ProviderVideo[] = []

  // A meio de uma importação grande, as páginas seguintes são de clips
  // antigos: lê-se primeiro a página mais recente para os clips acabados de
  // publicar não esperarem pelo fim da importação.
  if (cursor) {
    const newest = await provider.listVideos(tokens, { cursor: null, max: 20 })
    collected.push(...newest.videos)
  }

  const maxPages = MAX_DISCOVER_PAGES
  for (let page = 0; page < maxPages; page++) {
    const result = await provider.listVideos(tokens, { cursor, max: 20 })
    collected.push(...result.videos)
    lastPage = result.videos
    cursor = result.hasMore ? result.cursor : null
    if (!result.hasMore) break
    if (!cursor) throw new ProviderError('Paginação incompleta do TikTok.', 'unknown')
  }

  if (collected.length === 0) return { discovered: 0, refreshed: 0, cursor, newIds: [] }

  // A página mais recente e a da importação podem repetir um vídeo.
  const unique = [...new Map(collected.map((v) => [v.providerVideoId, v])).values()]
  collected.length = 0
  collected.push(...unique)

  const ids = collected.map((v) => v.providerVideoId)
  const { data: existing, error: existingError } = await admin
    .from('videos')
    .select(VIDEO_COLUMNS)
    .eq('social_account_id', account.id)
    .in('provider_video_id', ids)
  if (existingError) throw existingError

  const known = new Map((existing ?? []).map((v) => [v.provider_video_id, v]))
  const fresh = collected.filter((v) => !known.has(v.providerVideoId))

  const newIds = await insertNewVideos(admin, account, fresh)
  const refreshed = await updateMetrics(admin, known, collected)

  // Já se chegou a clips conhecidos: o resto do catálogo fica para a próxima
  // leitura completa, em vez de recomeçar a cada procura de clips novos.
  if (!fullPass && lastPage.some((v) => known.has(v.providerVideoId))) cursor = null

  return { discovered: newIds.length, refreshed, cursor, newIds }
}

async function refreshMetrics(
  admin: Admin,
  provider: SocialProvider,
  account: SocialAccount,
  tokens: Awaited<ReturnType<typeof usableTokens>>,
): Promise<{ refreshed: number; removed: number }> {
  const { data, error } = await admin
    .from('videos')
    .select(VIDEO_COLUMNS)
    .eq('social_account_id', account.id)
    .eq('is_deleted', false)
    .or(dueVideosFilter())
    .order('metrics_updated_at', { ascending: true, nullsFirst: true })
    .limit(MAX_REFRESH_VIDEOS)
  if (error) throw error

  const due = data ?? []
  if (due.length === 0) return { refreshed: 0, removed: 0 }

  const known = new Map(due.map((v) => [v.provider_video_id, v]))
  let refreshed = 0
  let removed = 0

  for (let i = 0; i < due.length; i += provider.batchSize) {
    const batch = due.slice(i, i + provider.batchSize)
    const returned = await provider.getVideosByIds(
      tokens,
      batch.map((v) => v.provider_video_id),
    )

    refreshed += await updateMetrics(admin, known, returned)

    // O que a API já não devolve deixou de estar público: sai da contagem,
    // mas o histórico fica.
    const returnedIds = new Set(returned.map((v) => v.providerVideoId))
    const missing = batch.filter((v) => !returnedIds.has(v.provider_video_id))
    if (missing.length > 0) {
      const { error: removeError } = await admin
        .from('videos')
        .update({ is_deleted: true })
        .in(
          'id',
          missing.map((v) => v.id),
        )
      if (removeError) throw removeError
      removed += missing.length
    }
  }

  return { refreshed, removed }
}

// ─── Ponto de entrada ────────────────────────────────────────────────────

async function runAccountSync(
  admin: Admin,
  account: SocialAccount,
  kind: SyncJobKind,
): Promise<SyncResult> {
  const accountId = account.id
  if (account.status === 'revoked') return { discovered: 0, refreshed: 0, removed: 0 }
  if (account.provider_user_id.startsWith('mock-') !== isMockMode()) throw new Error('A conta pertence a outro modo de integração.')

  if (/^(public|apify):/.test(account.provider_user_id)) {
    await markNeedsReauth(admin, accountId)
    throw new ProviderError('Esta conta precisa de entrar com o TikTok para autorizar a API oficial.', 'auth')
  }
  const provider = account.provider_user_id.startsWith('mock-') ? getProvider(account.provider) : tiktokProvider

  let result: SyncResult = { discovered: 0, refreshed: 0, removed: 0 }
  let nextCursor: string | null = account.discovery_cursor ?? null

  try {
    const tokens = await usableTokens(admin, provider, account)

    if (kind === 'profile') {
      await syncProfile(admin, provider, account, tokens)
    } else if (kind === 'refresh') {
      const { refreshed, removed } = await refreshMetrics(admin, provider, account, tokens)
      result = { discovered: 0, refreshed, removed }
    } else {
      // 'discover' faz também o perfil: é uma chamada barata e mantém os
      // seguidores atualizados sem um job dedicado.
      await syncProfile(admin, provider, account, tokens)
      const { discovered, refreshed, cursor, newIds } = await discover(admin, provider, account, tokens)
      nextCursor = cursor
      // Antes do ranking: um clip novo só conta depois de verificado.
      await verifyNewVideos(admin, account, newIds)
      result = { discovered, refreshed, removed: 0 }
    }
  } catch (error) {
    if (error instanceof ProviderError && error.kind === 'auth') {
      await markNeedsReauth(admin, accountId)
    }
    throw error
  }

  if (kind !== 'profile') {
    try { await reviewAutoExclusions(admin, account) }
    catch (error) { console.error('Revisão da verificação automática falhou:', error instanceof Error ? error.message : error) }
  }

  const { error: syncError } = await admin
    .from('social_accounts')
    .update({ last_synced_at: new Date().toISOString(), ...(kind === 'discover' ? {
      discovery_cursor: nextCursor,
      ...(nextCursor ? {} : { last_discovered_at: new Date().toISOString() }),
    } : {}) })
    .eq('id', accountId)
  if (syncError) throw syncError

  return result
}

/**
 * Recalcula rankings e históricos das contas indicadas, uma só vez por
 * competição mesmo que várias contas pertençam à mesma.
 */
export async function recomputeForAccounts(accountIds: string[]): Promise<void> {
  if (accountIds.length === 0) return
  const admin = createAdminClient()

  const { data: accounts, error: accountError } = await admin
    .from('social_accounts').select('clipper_profile_id').in('id', [...new Set(accountIds)])
  if (accountError) throw accountError
  const profileIds = [...new Set((accounts ?? []).map((a) => a.clipper_profile_id))]
  if (profileIds.length === 0) return

  const { data: participants, error: participantError } = await admin
    .from('leaderboard_participants').select('leaderboard_id')
    .in('clipper_profile_id', profileIds).eq('status', 'active')
  if (participantError) throw participantError

  // Sempre pela mesma ordem, para duas execuções em simultâneo não se bloquearem.
  for (const id of [...new Set((participants ?? []).map((p) => p.leaderboard_id))].sort()) {
    const { error } = await admin.rpc('recompute_leaderboard', { p_leaderboard_id: id })
    if (error) throw error
  }
  await recomputeHistory(admin, profileIds)
}

/**
 * Sincroniza uma conta. A fila passa `recompute: false` e recalcula tudo de
 * uma vez no fim do lote.
 */
export async function syncAccount(
  accountId: string,
  kind: SyncJobKind = 'discover',
  { recompute = true }: { recompute?: boolean } = {},
): Promise<SyncResult> {
  const db = createAdminClient()
  const lease = new Date(Date.now() + 5 * 60_000).toISOString()
  const { data: account, error } = await db.from('social_accounts').update({ sync_locked_until: lease })
    .eq('id', accountId).lt('sync_locked_until', new Date().toISOString()).select('*').maybeSingle()
  if (error) throw error
  if (!account) throw new ProviderError('Esta conta já está a ser sincronizada.', 'rate_limit')
  let result: SyncResult
  try { result = await runAccountSync(db, account, kind) }
  finally {
    await db.from('social_accounts').update({ sync_locked_until: new Date(0).toISOString() }).eq('id', accountId).eq('sync_locked_until', lease)
  }
  if (recompute) await recomputeForAccounts([accountId])
  return result
}
