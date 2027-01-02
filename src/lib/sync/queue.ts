import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { dueVideosFilter, recomputeForAccounts, syncAccount } from '@/lib/sync/account'
import { ProviderError } from '@/lib/providers/types'
import type { SyncJob, SyncJobKind } from '@/lib/db/types'
import { isMockMode } from '@/lib/providers/registry'
import { ACTIVITY_WINDOW_MS, discoverWaitMs, SHORTEST_WAIT_MS } from '@/lib/sync/cadence'

const MAX_ATTEMPTS = 5

/** Depois disto não se começa outra conta: a função tem 300 s para acabar tudo. */
const BATCH_BUDGET_MS = 180_000

/** Espera crescente entre tentativas: 15, 30, 60, 120 minutos. */
function backoffMinutes(attempts: number): number {
  return Math.min(15 * 2 ** (attempts - 1), 240)
}

/** Reclama trabalhos pendentes e marca-os como em execução. */
async function claim(limit: number): Promise<SyncJob[]> {
  const admin = createAdminClient()

  // Recover jobs abandoned by an interrupted worker after its account lease expires.
  const { error: recoveryError } = await admin.from('sync_jobs').update({ status: 'pending', started_at: null })
    .eq('status', 'running').lt('started_at', new Date(Date.now() - 10 * 60_000).toISOString())
  if (recoveryError) throw recoveryError

  const { data: candidates } = await admin
    .from('sync_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', new Date().toISOString())
    .order('priority', { ascending: true })
    .order('scheduled_for', { ascending: true })
    .limit(limit)

  if (!candidates || candidates.length === 0) return []

  const { data: claimed } = await admin
    .from('sync_jobs')
    .update({ status: 'running', started_at: new Date().toISOString() })
    .in(
      'id',
      candidates.map((job) => job.id),
    )
    .eq('status', 'pending') // não rouba trabalhos que outra execução já apanhou
    .select('*')

  return claimed ?? []
}

export type QueueReport = {
  processed: number
  failed: number
  discovered: number
  refreshed: number
}

async function markFailed(job: SyncJob, error: unknown): Promise<void> {
  const attempts = job.attempts + 1
  const message = error instanceof Error ? error.message
    : (error as { message?: string } | null)?.message ?? String(error)

  // Falha de autorização não se resolve com tentativas: a conta precisa
  // de ser religada pelo clipper.
  const permanent =
    (error instanceof ProviderError && error.kind === 'auth') || attempts >= MAX_ATTEMPTS

  await createAdminClient()
    .from('sync_jobs')
    .update({
      status: permanent ? 'error' : 'pending',
      attempts,
      last_error: message.slice(0, 500),
      finished_at: permanent ? new Date().toISOString() : null,
      started_at: null,
      scheduled_for: permanent
        ? job.scheduled_for
        : new Date(Date.now() + backoffMinutes(attempts) * 60_000).toISOString(),
    })
    .eq('id', job.id)
}

/** Consome a fila. Pensado para correr dentro do limite de tempo do cron. */
export async function runQueue(limit = 10): Promise<QueueReport> {
  const started = Date.now()
  const admin = createAdminClient()
  const jobs = await claim(limit)

  const report: QueueReport = { processed: 0, failed: 0, discovered: 0, refreshed: 0 }
  const synced: SyncJob[] = []
  const postponed: SyncJob[] = []

  for (const job of jobs) {
    if (Date.now() - started > BATCH_BUDGET_MS) {
      postponed.push(job)
      continue
    }
    try {
      const result = await syncAccount(job.social_account_id, job.kind, { recompute: false })
      synced.push(job)
      report.discovered += result.discovered
      report.refreshed += result.refreshed
    } catch (error) {
      report.failed += 1
      await markFailed(job, error)
    }
  }

  if (postponed.length > 0) {
    await admin.from('sync_jobs').update({ status: 'pending', started_at: null }).in('id', postponed.map((job) => job.id))
  }
  if (synced.length === 0) return report

  // As contas do lote costumam ser da mesma competição: recalcula-se uma vez
  // no fim. Se falhar, os trabalhos voltam à fila como qualquer outra falha.
  try {
    await recomputeForAccounts(synced.map((job) => job.social_account_id))
  } catch (error) {
    report.failed += synced.length
    for (const job of synced) await markFailed(job, error)
    return report
  }

  await admin
    .from('sync_jobs')
    .update({ status: 'done', finished_at: new Date().toISOString(), last_error: null })
    .in('id', synced.map((job) => job.id))
  report.processed = synced.length
  return report
}

export type ScheduleReport = { accounts: number; enqueued: number }

/**
 * Enche a fila com o que está em atraso.
 *
 * Só toca em contas ligadas a competições a decorrer — quando uma competição
 * termina, as contas dela deixam de custar chamadas à API.
 */
export async function scheduleJobs(now = Date.now()): Promise<ScheduleReport> {
  const admin = createAdminClient()
  const refreshTurn = new Date(now).getUTCMinutes() % 30 < 5

  // Primeiro as contas que já estão na altura: quase sempre não há nenhuma e acaba-se numa só leitura.
  let dueAccounts = admin
    .from('social_accounts')
    .select('id, clipper_profile_id, provider_user_id, discovery_cursor, last_discovered_at, created_at')
    .eq('status', 'connected')
  if (!refreshTurn) dueAccounts = dueAccounts.or(['discovery_cursor.not.is.null', 'last_discovered_at.is.null',
    `last_discovered_at.lte.${new Date(now - SHORTEST_WAIT_MS).toISOString()}`].join(','))
  const { data: candidates, error: candidatesError } = await dueAccounts
  if (candidatesError) throw candidatesError
  if (!candidates || candidates.length === 0) return { accounts: 0, enqueued: 0 }

  // Destas, as que já esperaram o tempo delas: quem está parado lê-se menos vezes (ver cadence.ts).
  const { data: recent, error: recentError } = await admin.from('videos').select('social_account_id, published_at')
    .in('social_account_id', candidates.map((account) => account.id))
    .gte('published_at', new Date(now - ACTIVITY_WINDOW_MS).toISOString())
    .order('published_at', { ascending: false }).limit(1000)
  if (recentError) throw recentError
  const lastClip = new Map<string, number>()
  for (const video of recent ?? []) if (!lastClip.has(video.social_account_id)) lastClip.set(video.social_account_id, Date.parse(video.published_at))
  // Lista cortada no limite: o último clip de quem falta é, no máximo, tão recente como o mais antigo da lista.
  const unknown = recent && recent.length >= 1000 ? Date.parse(recent[recent.length - 1].published_at) : 0
  const discoverDue = new Set<string>()
  const active = new Set<string>()
  for (const account of candidates) {
    const wait = discoverWaitMs(Math.max(lastClip.get(account.id) ?? unknown, Date.parse(account.created_at)), now)
    if (wait === SHORTEST_WAIT_MS) active.add(account.id)
    if (account.discovery_cursor || !account.last_discovered_at || now - Date.parse(account.last_discovered_at) >= wait) discoverDue.add(account.id)
  }
  const inTurn = candidates.filter((account) => discoverDue.has(account.id) || (refreshTurn && active.has(account.id)))
  if (inTurn.length === 0) return { accounts: 0, enqueued: 0 }

  const { data: activeBoards } = await admin
    .from('leaderboards')
    .select('id')
    .eq('status', 'active')

  if (!activeBoards || activeBoards.length === 0) return { accounts: 0, enqueued: 0 }

  const { data: participants } = await admin
    .from('leaderboard_participants')
    .select('clipper_profile_id')
    .eq('status', 'active')
    .in(
      'leaderboard_id',
      activeBoards.map((b) => b.id),
    )

  const profileIds = new Set((participants ?? []).map((p) => p.clipper_profile_id))
  const accounts = inTurn.filter((account) => profileIds.has(account.clipper_profile_id))
  if (accounts.length === 0) return { accounts: 0, enqueued: 0 }

  const eligible = accounts.filter((account) => !/^(public|apify):/.test(account.provider_user_id)
    && account.provider_user_id.startsWith('mock-') === isMockMode())
  if (eligible.length === 0) return { accounts: accounts.length, enqueued: 0 }

  // Numa só leitura: o que já está na fila e as contas que falharam há pouco
  // (essas esperam 6 horas).
  const { data: jobs, error: jobsError } = await admin.from('sync_jobs')
    .select('social_account_id, kind, status')
    .in('social_account_id', eligible.map((account) => account.id))
    .or(`status.in.(pending,running),and(status.eq.error,finished_at.gte.${new Date(now - 6 * 3_600_000).toISOString()})`)
  if (jobsError) throw jobsError
  const failed = new Set((jobs ?? []).filter((job) => job.status === 'error').map((job) => job.social_account_id))
  const queued = new Set((jobs ?? []).filter((job) => job.status !== 'error').map((job) => `${job.social_account_id}:${job.kind}`))
  const ready = eligible.filter((account) => !failed.has(account.id))
  if (ready.length === 0) return { accounts: accounts.length, enqueued: 0 }

  const wanted: { social_account_id: string; kind: SyncJobKind; priority: number }[] = ready
    .filter((account) => discoverDue.has(account.id))
    .map((account) => ({ social_account_id: account.id, kind: 'discover', priority: 50 }))

  // Atualização de métricas: de 30 em 30 minutos, e só nas contas ativas (ou
  // que vão ser lidas agora) com vídeos por atualizar. O que não couber nas 1000 linhas fica para a volta seguinte.
  if (refreshTurn) {
    const { data: due, error: dueError } = await admin.from('videos').select('social_account_id')
      .in('social_account_id', ready.map((account) => account.id)).eq('is_deleted', false)
      .or(dueVideosFilter(now))
      .order('metrics_updated_at', { ascending: true, nullsFirst: true }).limit(1000)
    if (dueError) throw dueError
    for (const id of new Set((due ?? []).map((video) => video.social_account_id))) {
      wanted.push({ social_account_id: id, kind: 'refresh', priority: 100 })
    }
  }

  const missing = wanted.filter((job) => !queued.has(`${job.social_account_id}:${job.kind}`))
  if (missing.length === 0) return { accounts: accounts.length, enqueued: 0 }

  const { error } = await admin.from('sync_jobs').insert(missing)
  if (!error) return { accounts: accounts.length, enqueued: missing.length }
  if (error.code !== '23505') throw error

  // Alguém pôs um destes trabalhos na fila entretanto: um a um, sem duplicar.
  let enqueued = 0
  for (const job of missing) {
    const { data } = await admin.rpc('enqueue_sync_job', {
      p_social_account_id: job.social_account_id, p_kind: job.kind, p_priority: job.priority,
    })
    if (data) enqueued += 1
  }
  return { accounts: accounts.length, enqueued }
}
