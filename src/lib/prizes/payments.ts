import 'server-only'
import type Stripe from 'stripe'
import { revalidateTag } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicEnv } from '@/lib/config/env'
import { creatorIsMember, getSubscription, stripe } from '@/lib/billing/stripe'
import { currentPeriodKey, periodLabel, periodTitle, startPeriodKey, upcomingStart, ALL_TIME } from '@/lib/period'
import type { Leaderboard, PrizePayment, PrizePayout } from '@/lib/db/types'
import { money } from '@/lib/format'
import { closedPeriods, prizeFees, rewardsForPeriod, splitPrizes, type DuePrize, type PeriodReward, type PrizeShare } from './model'
import { feeFreePeriod, percentLabel } from './fees'

const appUrl = () => (publicEnv.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
/** Pagar prémios só precisa da chave do Stripe (não dos preços da subscrição). */
export const prizesConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY?.trim())
export const prizeTitle = (periodKey: string) => periodKey === ALL_TIME ? 'Prémios da competição' : `Prémios de ${periodTitle(periodKey).replace('Corrida de ', '')}`

type Board = Pick<Leaderboard, 'id' | 'name' | 'creator_id' | 'period_mode' | 'timezone' | 'starts_at' | 'ends_at' | 'status'>

/** Períodos fechados deste leaderboard (mais recente primeiro). */
export async function payablePeriods(board: Board) {
  const { data, error } = await createAdminClient().from('leaderboard_entries').select('period_key').eq('leaderboard_id', board.id)
  if (error) throw error
  // Quem entra antes de a competição começar já tem linhas (a zero) nesse mês: não há prémios a pagar por ele.
  const start = startPeriodKey(board)
  return closedPeriods(board, (data ?? []).map(row => row.period_key).filter(key => key >= start), currentPeriodKey(board))
}

/** Os prémios que estavam em vigor neste período (ver reward_snapshots): mudá-los depois não altera os meses fechados. */
async function rewardsOf(leaderboardId: string, periodKey: string): Promise<PeriodReward[]> {
  const db = createAdminClient()
  // Por esta ordem: se os prémios mudarem entre as duas leituras, a cópia antiga nunca fica por ver.
  const { data: current, error } = await db.from('rewards').select('position,amount_cents').eq('leaderboard_id', leaderboardId)
  if (error) throw error
  if (periodKey === ALL_TIME) return current ?? []
  const { data: snapshots, error: snapshotsError } = await db.from('reward_snapshots').select('period_key,rewards')
    .eq('leaderboard_id', leaderboardId)
  // Sem a tabela (migração 0027 por aplicar), contam os prémios atuais.
  if (snapshotsError && snapshotsError.code !== '42P01' && snapshotsError.code !== 'PGRST205') throw snapshotsError
  return rewardsForPeriod(snapshots ?? [], current ?? [], periodKey)
}

/**
 * Quem ganha quanto neste período, pelo ranking final e pelos prémios definidos.
 * `poolCents`: o prémio total do mês (todos os lugares definidos), que fixa a percentagem da taxa.
 */
export async function prizeSplit(leaderboardId: string, periodKey: string): Promise<{ shares: PrizeShare[]; poolCents: number }> {
  const db = createAdminClient()
  const rewards = await rewardsOf(leaderboardId, periodKey)
  const paid = rewards.filter(r => (r.amount_cents ?? 0) > 0)
  const poolCents = paid.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0)
  const positions = paid.map(r => r.position)
  if (!positions.length) return { shares: [], poolCents }
  const { data: entries, error: entriesError } = await db.from('leaderboard_entries').select('participant_id,rank')
    .eq('leaderboard_id', leaderboardId).eq('period_key', periodKey).in('rank', positions)
  if (entriesError) throw entriesError
  const ids = (entries ?? []).map(e => e.participant_id)
  if (!ids.length) return { shares: [], poolCents }
  // Desqualificados não recebem (a posição fica sem prémio).
  const { data: participants, error: participantsError } = await db.from('leaderboard_participants')
    .select('id,clipper_profile_id').in('id', ids).eq('status', 'active')
  if (participantsError) throw participantsError
  const profileOf = new Map((participants ?? []).map(p => [p.id, p.clipper_profile_id]))
  return { poolCents, shares: splitPrizes(rewards, (entries ?? []).filter(e => profileOf.has(e.participant_id))
    .map(e => ({ rank: e.rank, participantId: e.participant_id, clipperProfileId: profileOf.get(e.participant_id)! }))) }
}

/** Os prémios do período que acabou de fechar, se ainda não foram entregues. Os mais antigos ficam nas Definições. */
export async function duePrize(board: Board): Promise<DuePrize | null> {
  if (!prizesConfigured()) return null
  const [periodKey] = await payablePeriods(board)
  return periodKey ? prizeFor(board, periodKey) : null
}

/**
 * Os prémios do período que está a decorrer, pelo ranking atual. A página mostra logo o "Entregar prémios"
 * quando o contador chega a zero, sem esperar pelo servidor; depois o refresh traz os valores finais.
 */
export async function upcomingPrize(board: Board): Promise<DuePrize | null> {
  if (!prizesConfigured() || upcomingStart(board)) return null
  return prizeFor(board, currentPeriodKey(board))
}

async function prizeFor(board: Board, periodKey: string): Promise<DuePrize | null> {
  if (await paidPayment(board.id, periodKey)) return null
  const [{ shares: split, poolCents }, processing, member] = await Promise.all([
    prizeSplit(board.id, periodKey), processingPayment(board.id, periodKey), creatorIsMember(board.creator_id)])
  if (!split.length) return null
  const ids = split.map(share => share.clipperProfileId)
  const db = createAdminClient()
  const [{ data: profiles }, { data: accounts }] = await Promise.all([
    db.from('clipper_profiles').select('id,display_name,avatar_url,discord').in('id', ids),
    db.from('social_accounts').select('clipper_profile_id,username,avatar_url').in('clipper_profile_id', ids).eq('provider', 'tiktok'),
  ])
  const profileOf = new Map((profiles ?? []).map(p => [p.id, p]))
  const accountOf = new Map((accounts ?? []).map(a => [a.clipper_profile_id, a]))
  return { periodKey, periodName: periodKey === ALL_TIME ? 'A competição' : periodLabel(periodKey), processing,
    fees: prizeFees(poolCents, split.map(share => share.amountCents), member || feeFreePeriod(periodKey)),
    amountCents: split.reduce((sum, share) => sum + share.amountCents, 0),
    winners: split.map(share => ({ position: share.position, amountCents: share.amountCents,
      name: profileOf.get(share.clipperProfileId)?.display_name ?? 'Clipper', username: accountOf.get(share.clipperProfileId)?.username ?? null,
      discord: profileOf.get(share.clipperProfileId)?.discord ?? null,
      avatarUrl: profileOf.get(share.clipperProfileId)?.avatar_url ?? accountOf.get(share.clipperProfileId)?.avatar_url ?? null })) }
}

/**
 * Entrega direta sem taxa (membro, ou mês antes de FEES_START): o streamer pagou diretamente a cada clipper. Fica registado como entregue
 * (sem saque no site), para o retângulo desaparecer e os clippers verem o prémio como pago.
 * Quem não é membro paga primeiro a taxa (createPrizeCheckout com method 'manual').
 */
export async function recordManualPayment(board: Board, periodKey: string) {
  if (!(await payablePeriods(board)).includes(periodKey)) throw new Error('Este período ainda não terminou.')
  if (await paidPayment(board.id, periodKey)) return
  const { shares: split } = await prizeSplit(board.id, periodKey)
  if (!split.length) throw new Error('Não há prémios para entregar neste período.')
  const db = createAdminClient()
  const now = new Date().toISOString()
  const { data: payment, error } = await db.from('prize_payments').insert({
    leaderboard_id: board.id, period_key: periodKey, method: 'manual', status: 'paid', paid_at: now,
    prizes_cents: split.reduce((sum, share) => sum + share.amountCents, 0), fee_cents: 0,
  }).select('id').single()
  if (error?.code === '23505') return // já entregue (dois cliques)
  if (error) throw error
  const { error: payoutsError } = await db.from('prize_payouts').insert(split.map(share => ({
    payment_id: payment.id, position: share.position, amount_cents: share.amountCents, fee_cents: 0, status: 'paid' as const,
    participant_id: share.participantId, clipper_profile_id: share.clipperProfileId, transferred_at: now,
  })))
  if (payoutsError) throw payoutsError
  await refreshBoard(board.id)
}

/** Prémios entregues: a página pública deixa de mostrar o "Entregar prémios". */
async function refreshBoard(leaderboardId: string | null) {
  if (!leaderboardId) return
  const { data: board } = await createAdminClient().from('leaderboards').select('slug').eq('id', leaderboardId).maybeSingle()
  if (board) try { revalidateTag(`lb:${board.slug}`) } catch { /* fora de um pedido (scripts) */ }
}

/** Há um pagamento por Multibanco à espera da referência (o Checkout terminou, o dinheiro ainda não chegou)? */
async function processingPayment(leaderboardId: string, periodKey: string) {
  const { data } = await createAdminClient().from('prize_payments').select('id').eq('leaderboard_id', leaderboardId)
    .eq('period_key', periodKey).eq('status', 'pending').not('stripe_payment_intent_id', 'is', null).limit(1)
  return Boolean(data?.length)
}

export async function paidPayment(leaderboardId: string, periodKey: string) {
  const { data } = await createAdminClient().from('prize_payments').select('*')
    .eq('leaderboard_id', leaderboardId).eq('period_key', periodKey).eq('status', 'paid').maybeSingle()
  return data as PrizePayment | null
}

export async function payoutsOf(paymentId: string) {
  const { data, error } = await createAdminClient().from('prize_payouts').select('*').eq('payment_id', paymentId).order('position')
  if (error) throw error
  return (data ?? []) as PrizePayout[]
}

/**
 * Cria o Checkout do Stripe. A divisão fica guardada já (a "fotografia" do ranking final).
 * - 'stripe' (automático): o streamer paga exatamente o valor dos prémios; a taxa e os 2,10 € por vencedor saem da parte
 *   de cada clipper, que só a pode levantar quando o pagamento for confirmado.
 * - 'manual' (entrega direta): o streamer paga só a taxa do farmerrr; confirmado o pagamento, os prémios ficam entregues.
 *   Membros não têm taxa: fica logo registado como entregue e devolve null (sem Checkout).
 */
export async function createPrizeCheckout({ userId, email, board, periodKey, returnPath, method }: {
  userId: string; email?: string; board: Board; periodKey: string; returnPath: string; method: 'stripe' | 'manual'
}): Promise<string | null> {
  if (!(await payablePeriods(board)).includes(periodKey)) throw new Error('Este período ainda não terminou.')
  if (await paidPayment(board.id, periodKey)) throw new Error('Os prémios deste período já foram pagos.')
  const { shares: split, poolCents } = await prizeSplit(board.id, periodKey)
  if (!split.length) throw new Error('Não há prémios para pagar neste período.')
  const prizes = split.reduce((sum, share) => sum + share.amountCents, 0)
  const fees = prizeFees(poolCents, split.map(share => share.amountCents),
    feeFreePeriod(periodKey) || await creatorIsMember(board.creator_id))
  const manual = method === 'manual'
  if (manual && fees.manualFeeCents === 0) { await recordManualPayment(board, periodKey); return null }
  if (!manual && !fees.automatic) throw new Error('O pagamento pela plataforma precisa de um prémio total de 100 € e 10 € por lugar.')

  const db = createAdminClient()
  const deducted = split.map((share, i) => share.amountCents - fees.netCents[i])
  const { data: payment, error } = await db.from('prize_payments').insert({
    leaderboard_id: board.id, period_key: periodKey, prizes_cents: prizes, method,
    fee_cents: manual ? fees.manualFeeCents : deducted.reduce((sum, cents) => sum + cents, 0),
  }).select('id').single()
  if (error) throw error
  const { error: payoutsError } = await db.from('prize_payouts').insert(split.map((share, i) => ({
    payment_id: payment.id, position: share.position, participant_id: share.participantId, clipper_profile_id: share.clipperProfileId,
    // Automático: líquido (prémio − taxa − 2,10 €). Manual: o prémio inteiro, entregue pelo streamer.
    amount_cents: manual ? share.amountCents : fees.netCents[i], fee_cents: manual ? 0 : deducted[i],
  })))
  if (payoutsError) throw payoutsError

  const customer = (await getSubscription(userId))?.stripe_customer_id
  const metadata = { kind: 'prize_payment', prize_payment_id: payment.id, leaderboard_id: board.id, period_key: periodKey, method }
  const title = prizeTitle(periodKey)
  const name = manual ? `Taxa farmerrr — ${title} — ${board.name}` : `${title} — ${board.name}`
  const session = await stripe().checkout.sessions.create({
    mode: 'payment', locale: 'pt', client_reference_id: userId, metadata,
    ...(customer ? { customer } : { customer_email: email }),
    line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: manual ? fees.manualFeeCents : prizes,
      product_data: { name, description: manual ? `${percentLabel(fees.percent)} sobre ${money(prizes)} em prémios entregues diretamente`
        : `${split.length} ${split.length === 1 ? 'clipper' : 'clippers'} premiados` } } }],
    payment_intent_data: { transfer_group: `prize_${payment.id}`, metadata, description: name },
    success_url: `${appUrl()}/api/stripe/retorno?session_id={CHECKOUT_SESSION_ID}&seguinte=${encodeURIComponent(returnPath)}`,
    cancel_url: `${appUrl()}${returnPath}`,
  })
  await db.from('prize_payments').update({ stripe_checkout_session_id: session.id }).eq('id', payment.id)
  return session.url!
}

const idOf = (value: string | { id: string } | null | undefined) => typeof value === 'string' ? value : value?.id ?? null

/**
 * Checkout concluído (webhook ou regresso do Checkout). Pode ser chamado várias vezes.
 * Multibanco é assíncrono: a sessão termina "unpaid" e o pagamento chega mais tarde (async_payment_succeeded).
 * Devolve null se a sessão não for de prémios.
 */
export async function settlePrizeCheckout(session: Stripe.Checkout.Session): Promise<'paid' | 'delivered' | 'processing' | 'refunded' | null> {
  const paymentId = session.metadata?.kind === 'prize_payment' ? session.metadata.prize_payment_id : null
  if (!paymentId) return null
  // Taxa da entrega direta: paga a taxa, os prémios ficam entregues (sem saque no site).
  const manual = session.metadata?.method === 'manual'
  if (session.payment_status !== 'paid') {
    // Multibanco: o Checkout terminou mas a referência ainda não foi paga. Fica marcado (o retângulo deixa de
    // deixar pagar outra vez) até chegar o async_payment_succeeded ou o async_payment_failed.
    const pendingIntent = session.status === 'complete' ? idOf(session.payment_intent) : null
    if (pendingIntent) await createAdminClient().from('prize_payments').update({ stripe_payment_intent_id: pendingIntent })
      .eq('id', paymentId).eq('status', 'pending')
    return 'processing'
  }
  const intentId = idOf(session.payment_intent)
  if (!intentId) return 'processing'
  const intent = await stripe().paymentIntents.retrieve(intentId)
  const db = createAdminClient()
  const { data: updated, error } = await db.from('prize_payments')
    .update({ status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent_id: intentId, stripe_charge_id: idOf(intent.latest_charge) })
    .eq('id', paymentId).eq('status', 'pending').select('id,leaderboard_id')
  if (error?.code === '23505') {
    // Já havia outro pagamento deste período (ex.: dois Checkouts abertos, um por Multibanco): devolve-se este.
    await stripe().refunds.create({ payment_intent: intentId, reason: 'duplicate' }, { idempotencyKey: `prize-duplicate-${paymentId}` })
    await db.from('prize_payments').update({ status: 'refunded', stripe_payment_intent_id: intentId }).eq('id', paymentId)
    await db.from('prize_payouts').update({ status: 'canceled' }).eq('payment_id', paymentId)
    return 'refunded'
  }
  if (error) throw error
  if (updated?.length) {
    await db.from('prize_payouts').update(manual ? { status: 'paid', transferred_at: new Date().toISOString() } : { status: 'available' })
      .eq('payment_id', paymentId).eq('status', 'awaiting_payment')
    await refreshBoard(updated[0].leaderboard_id)
  }
  return manual ? 'delivered' : 'paid'
}

/** Checkout abandonado ou Multibanco que não foi pago a tempo. */
export async function expirePrizeCheckout(session: Stripe.Checkout.Session) {
  const paymentId = session.metadata?.kind === 'prize_payment' ? session.metadata.prize_payment_id : null
  if (!paymentId) return
  const db = createAdminClient()
  await db.from('prize_payments').update({ status: 'expired' }).eq('id', paymentId).eq('status', 'pending')
  await db.from('prize_payouts').update({ status: 'canceled' }).eq('payment_id', paymentId).eq('status', 'awaiting_payment')
}

/**
 * O pagamento do streamer foi reembolsado por completo (no dashboard do Stripe): os prémios ainda não sacados deixam de
 * estar disponíveis. Os que já foram transferidos ficam como estão (podem ser revertidos à mão no Stripe).
 */
export async function refundPrizeCharge(charge: Stripe.Charge) {
  if (!charge.refunded) return
  const db = createAdminClient()
  const { data: payment } = await db.from('prize_payments').select('id').eq('stripe_charge_id', charge.id).maybeSingle()
  if (!payment) return
  await db.from('prize_payments').update({ status: 'refunded' }).eq('id', payment.id)
  await db.from('prize_payouts').update({ status: 'canceled' }).eq('payment_id', payment.id).in('status', ['awaiting_payment', 'available'])
}

/** Um mês de prémios já pago ou entregue pelo streamer, com os vencedores. */
export type PaidPrizeMonth = {
  id: string
  title: string
  method: 'stripe' | 'manual'
  paidAt: string | null
  prizesCents: number
  feeCents: number
  currency: string
  winners: { position: number; name: string; avatarUrl: string | null; amountCents: number; status: PrizePayout['status'] }[]
}

/** Histórico do streamer: prémios pagos no site ou entregues diretamente, mais recentes primeiro. */
export async function paidPrizeMonths(leaderboardId: string): Promise<PaidPrizeMonth[]> {
  const db = createAdminClient()
  const { data: payments, error } = await db.from('prize_payments').select('*').eq('leaderboard_id', leaderboardId)
    .eq('status', 'paid').order('paid_at', { ascending: false })
  if (error) throw error
  if (!payments?.length) return []
  const { data: payouts } = await db.from('prize_payouts').select('*').in('payment_id', payments.map(p => p.id)).order('position')
  const profileIds = [...new Set((payouts ?? []).map(p => p.clipper_profile_id).filter((id): id is string => !!id))]
  const { data: profiles } = profileIds.length
    ? await db.from('clipper_profiles').select('id,display_name,avatar_url').in('id', profileIds) : { data: [] }
  const profileOf = new Map((profiles ?? []).map(p => [p.id, p]))
  return (payments as PrizePayment[]).map(payment => ({
    id: payment.id, title: prizeTitle(payment.period_key), method: payment.method, paidAt: payment.paid_at,
    prizesCents: payment.prizes_cents, feeCents: payment.fee_cents, currency: payment.currency,
    winners: (payouts ?? []).filter(p => p.payment_id === payment.id).map(p => {
      const profile = p.clipper_profile_id ? profileOf.get(p.clipper_profile_id) : undefined
      // Pago no site: o prémio do clipper é o líquido mais a taxa e os custos que lhe saíram.
      return { position: p.position, name: profile?.display_name ?? 'Clipper', avatarUrl: profile?.avatar_url ?? null,
        amountCents: payment.method === 'manual' ? p.amount_cents : p.amount_cents + p.fee_cents, status: p.status }
    }),
  }))
}
