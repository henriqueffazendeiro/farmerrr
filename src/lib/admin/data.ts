import 'server-only'
import { requireAdmin } from '@/lib/admin/access'
import { isMemberRow } from '@/lib/billing/stripe'
import { PREVIEW_MEMBER_SLUGS, SANDBOX_SLUG } from '@/lib/leaderboards/demo'
import { currentPeriodKey } from '@/lib/period'
import { feeFreePeriod, manualFeeCents } from '@/lib/prizes/fees'
import { createAdminClient } from '@/lib/supabase/admin'

/** Páginas com dados inventados ou copiados: ficam fora de toda a página de admin. */
/** Páginas do próprio admin: ficam de fora, e as contas delas também. */
const OWN_SLUGS = ['henriqueffazendeironft', 'drawerlock-company']
const DEMO_SLUGS = new Set([SANDBOX_SLUG, ...PREVIEW_MEMBER_SLUGS, 'henriqueffazendeiro', ...OWN_SLUGS])
/** Prefixos dos IDs criados pelos scripts de demonstração (um open_id verdadeiro do TikTok nunca começa assim). */
const DEMO_ACCOUNT = /^(ficticio-|mock-|luisclips-)/

const PAGE = 1000
type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/** O Supabase devolve no máximo 1000 linhas por pedido: lê tudo, página a página. */
async function readAll<T>(query: (from: number, to: number) => Result<T>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1)
    if (error) throw new Error(`[admin] ${error.message}`)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

async function readUsers(db: ReturnType<typeof createAdminClient>) {
  const users = []
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE })
    if (error) throw new Error(`[admin] ${error.message}`)
    users.push(...data.users)
    if (data.users.length < PAGE) return users
  }
}

const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + Number(value(row)), 0)

export async function getAdminOverview() {
  // Lê com service role (ignora a RLS): a permissão é confirmada aqui, e não só na página.
  await requireAdmin()
  const db = createAdminClient()

  const [allUsers, creators, allBoards, participants, accounts, videos, subscriptions, payments, payouts, allStreams, rewards, invites, failedJobs] = await Promise.all([
    readUsers(db),
    readAll((a, b) => db.from('creators').select('id,owner_id,name').order('id').range(a, b)),
    readAll((a, b) => db.from('leaderboards').select('id,creator_id,name,slug,created_at,period_mode,timezone').order('created_at', { ascending: false }).order('id').range(a, b)),
    readAll((a, b) => db.from('leaderboard_participants').select('leaderboard_id,clipper_profile_id,status,joined_at').order('id').range(a, b)),
    readAll((a, b) => db.from('social_accounts').select('id,clipper_profile_id,provider_user_id,username,display_name,avatar_url,profile_url,status,last_synced_at,created_at').order('id').range(a, b)),
    readAll((a, b) => db.from('videos').select('social_account_id,latest_views').eq('is_deleted', false).order('id').range(a, b)),
    readAll((a, b) => db.from('subscriptions').select('profile_id,status,plan,current_period_end').order('id').range(a, b)),
    readAll((a, b) => db.from('prize_payments').select('id,leaderboard_id,prizes_cents,fee_cents,status,method').order('id').range(a, b)),
    readAll((a, b) => db.from('prize_payouts').select('payment_id,amount_cents,status,last_error').order('id').range(a, b)),
    readAll((a, b) => db.from('stream_connections').select('id,creator_id,platform,channel_name,channel_url,status').order('id').range(a, b)),
    readAll((a, b) => db.from('rewards').select('leaderboard_id,position,amount_cents').gt('amount_cents', 0).order('id').range(a, b)),
    readAll((a, b) => db.from('courtesy_invites').select('code,used_at').order('code').range(a, b)),
    db.from('sync_jobs').select('id', { count: 'exact', head: true }).eq('status', 'error')
      .gte('created_at', new Date(Date.now() - 86_400_000).toISOString()),
  ])
  if (failedJobs.error) throw new Error(`[admin] ${failedJobs.error.message}`)

  const boards = allBoards.filter((board) => !DEMO_SLUGS.has(board.slug))
  const demoCreators = new Set(allBoards.filter((board) => DEMO_SLUGS.has(board.slug)).map((board) => board.creator_id))
  const streams = allStreams.filter((stream) => !demoCreators.has(stream.creator_id))

  const periods = [...new Set(boards.map(currentPeriodKey))]
  const entries = periods.length
    ? await readAll((a, b) => db.from('leaderboard_entries').select('leaderboard_id,period_key,total_views,video_count,rank').in('period_key', periods).order('id').range(a, b))
    : []

  const ownCreators = new Set(allBoards.filter((board) => OWN_SLUGS.includes(board.slug)).map((board) => board.creator_id))
  const ownUsers = new Set(creators.filter((creator) => ownCreators.has(creator.id)).map((creator) => creator.owner_id))
  const users = allUsers.filter((user) => !ownUsers.has(user.id))

  const emailOf = new Map(users.map((user) => [user.id, user.email ?? null]))
  const creatorOf = new Map(creators.map((creator) => [creator.id, creator]))
  const subscriptionOf = new Map(subscriptions.map((row) => [row.profile_id, row]))
  const boardOf = new Map(allBoards.map((board) => [board.id, board]))

  const pages = boards.map((board) => {
    const creator = creatorOf.get(board.creator_id)
    const period = currentPeriodKey(board)
    const prizes = rewards.filter((reward) => reward.leaderboard_id === board.id).sort((a, b) => a.position - b.position)
      .map((reward) => ({ position: reward.position, cents: reward.amount_cents ?? 0 }))
    const month = entries.filter((entry) => entry.leaderboard_id === board.id && entry.period_key === period)
    const member = Boolean(creator?.owner_id) && isMemberRow(subscriptionOf.get(creator!.owner_id!))
    // A parte do farmerrr (sem os custos do Stripe) se o mês acabasse agora: só contam os lugares que já têm clipper.
    const ranks = new Set(month.map((entry) => entry.rank))
    const won = prizes.filter((prize) => ranks.has(prize.position)).map((prize) => prize.cents)
    const prizeTotal = sum(prizes, (prize) => prize.cents)
    // Nos meses sem taxa não se recebe nada; feeMax continua a mostrar quanto os mesmos prémios rendem num mês normal.
    const feeEstimate = manualFeeCents(prizeTotal, won, { member: member || feeFreePeriod(period) })
    const feeMax = manualFeeCents(prizeTotal, prizes.map((prize) => prize.cents), { member })
    return {
      id: board.id, name: board.name, slug: board.slug, createdAt: board.created_at,
      member, feeEstimate, feeMax,
      owner: creator?.owner_id ? emailOf.get(creator.owner_id) ?? null : null,
      channels: streams.filter((stream) => stream.creator_id === board.creator_id)
        .map((stream) => ({ id: stream.id, platform: stream.platform, name: stream.channel_name, url: stream.channel_url })),
      prizes, prizeTotal,
      clippers: participants.filter((row) => row.leaderboard_id === board.id && row.status === 'active').length,
      clips: sum(month, (entry) => entry.video_count),
      views: sum(month, (entry) => entry.total_views),
    }
  }).sort((a, b) => b.feeEstimate - a.feeEstimate || b.feeMax - a.feeMax || b.prizeTotal - a.prizeTotal || b.views - a.views)

  const people = users.map((user) => {
    const subscription = subscriptionOf.get(user.id)
    return {
      id: user.id, email: user.email ?? 'sem email', createdAt: user.created_at, lastSignInAt: user.last_sign_in_at ?? null,
      plan: !isMemberRow(subscription) ? 'Gratuito' : subscription?.plan === 'cortesia' ? 'Cortesia' : 'Membro',
      slugs: boards.filter((board) => creatorOf.get(board.creator_id)?.owner_id === user.id).map((board) => board.slug),
    }
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const realAccounts = accounts.filter((account) => !DEMO_ACCOUNT.test(account.provider_user_id))
  const realIds = new Set(realAccounts.map((account) => account.id))
  const realVideos = videos.filter((video) => realIds.has(video.social_account_id))
  const clippers = realAccounts.map((account) => {
    const own = realVideos.filter((video) => video.social_account_id === account.id)
    return {
      id: account.id, name: account.display_name ?? account.username ?? 'Sem nome', username: account.username,
      avatarUrl: account.avatar_url, profileUrl: account.profile_url, status: account.status,
      lastSyncedAt: account.last_synced_at, createdAt: account.created_at,
      clips: own.length, views: sum(own, (video) => video.latest_views),
      slugs: participants.filter((row) => row.clipper_profile_id === account.clipper_profile_id)
        .flatMap((row) => boardOf.get(row.leaderboard_id)?.slug ?? []).filter((slug) => !DEMO_SLUGS.has(slug)),
    }
  }).sort((a, b) => b.views - a.views)

  const isDemoPayment = (id: string | null) => id !== null && DEMO_SLUGS.has(boardOf.get(id)?.slug ?? '')
  const paid = payments.filter((payment) => payment.status === 'paid' && !isDemoPayment(payment.leaderboard_id))
  const realPaymentIds = new Set(payments.filter((payment) => !isDemoPayment(payment.leaderboard_id)).map((payment) => payment.id))
  const realPayouts = payouts.filter((payout) => realPaymentIds.has(payout.payment_id))

  const alerts = [
    ...clippers.filter((clipper) => clipper.status !== 'connected').map((clipper) => `TikTok de ${clipper.name}: tem de voltar a ligar a conta.`),
    ...streams.filter((stream) => stream.status !== 'connected').map((stream) => `Canal ${stream.channel_name} (${stream.platform}): tem de voltar a ser ligado.`),
    ...realPayouts.filter((payout) => payout.last_error && payout.status !== 'paid').map((payout) => `Transferência de prémio falhou: ${payout.last_error}`),
    ...(failedJobs.count ? [`Sincronizações falhadas nas últimas 24 horas: ${failedJobs.count}.`] : []),
  ]

  return {
    pages, people, clippers, alerts,
    totals: {
      accounts: users.length,
      newAccounts: users.filter((user) => Date.now() - Date.parse(user.created_at) < 30 * 86_400_000).length,
      members: people.filter((person) => person.plan === 'Membro').length,
      courtesy: people.filter((person) => person.plan === 'Cortesia').length,
      pages: pages.length,
      withoutPrizes: pages.filter((page) => page.prizes.length === 0).length,
      clippers: clippers.length,
      clips: realVideos.length,
      views: sum(realVideos, (video) => video.latest_views),
      prizes: sum(paid, (payment) => payment.prizes_cents),
      fees: sum(paid, (payment) => payment.fee_cents),
      waiting: sum(realPayouts.filter((payout) => payout.status === 'available' || payout.status === 'transferring'), (payout) => payout.amount_cents),
      feeEstimate: sum(pages, (page) => page.feeEstimate),
      feeMax: sum(pages, (page) => page.feeMax),
      invitesOpen: invites.filter((invite) => !invite.used_at).length,
      invites: invites.length,
    },
  }
}
