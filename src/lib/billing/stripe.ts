import 'server-only'
import Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SubscriptionStatus } from '@/lib/db/types'

/**
 * A plataforma é gratuita. A adesão de membro (plano anual, 200 €/ano) tira a taxa do farmerrr sobre os prémios.
 * Sem STRIPE_SECRET_KEY + preço anual configurados, não é possível tornar-se membro.
 */
const env = (name: string) => process.env[name]?.trim() || ''
export const yearlyPrice = () => env('STRIPE_PRICE_YEARLY')
export const billingConfigured = () => Boolean(env('STRIPE_SECRET_KEY') && yearlyPrice())

/**
 * O ID guardado não existe nesta conta/modo do Stripe: foi criado com chaves de teste (e agora usamos live),
 * ou foi apagado no dashboard. Nesses casos cria-se um novo em vez de falhar.
 */
export function isStaleStripeId(error: unknown) {
  const e = error as { code?: string; raw?: { code?: string }; message?: string } | null
  const code = e?.code ?? e?.raw?.code
  return code === 'resource_missing' || code === 'account_invalid'
    || /testmode key|test mode key|livemode key|No such (customer|account)/i.test(e?.message ?? '')
}

let client: Stripe | null = null
export function stripe() {
  if (!client) client = new Stripe(env('STRIPE_SECRET_KEY'), { apiVersion: '2025-02-24.acacia', appInfo: { name: 'farmerrr' } })
  return client
}

export type SubscriptionRow = {
  status: SubscriptionStatus
  plan: string
  trial_ends_at: string | null
  current_period_end: string | null
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
}

/** Estados que mantêm a página pública. 'past_due': o Stripe ainda está a tentar cobrar (dá margem ao streamer). */
export const ACTIVE_STATUSES: SubscriptionStatus[] = ['trialing', 'active', 'past_due']
type StatusRow = Pick<SubscriptionRow, 'status'> & Partial<Pick<SubscriptionRow, 'plan' | 'current_period_end'>>
/** Uma cortesia com data de fim (ex.: oferta até ao fim de janeiro) deixa de contar a partir dessa data. */
const courtesyExpired = (row: StatusRow, now = Date.now()) => row.plan === 'cortesia' && !!row.current_period_end && Date.parse(row.current_period_end) <= now
export const isActive = (row: StatusRow | null | undefined, now = Date.now()) => !!row && ACTIVE_STATUSES.includes(row.status) && !courtesyExpired(row, now)

export async function getSubscription(profileId: string): Promise<SubscriptionRow | null> {
  const { data } = await createAdminClient().from('subscriptions')
    .select('status,plan,trial_ends_at,current_period_end,stripe_customer_id,stripe_subscription_id')
    .eq('profile_id', profileId).maybeSingle()
  return data
}

/** Dias depois do fim do mês em que a adesão acabou durante os quais ainda se é membro, para pagar os prémios desse mês sem taxa. */
export const MEMBER_GRACE_DAYS = 7

/** Até quando uma adesão que acaba em `endIso` ainda conta como membro: 7 dias depois do fim desse mês (em Lisboa). */
export function memberGraceEnd(endIso: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date(Date.parse(endIso) - 1))
  const year = Number(parts.find(p => p.type === 'year')?.value)
  const month = Number(parts.find(p => p.type === 'month')?.value) // 1–12: Date.UTC(year, month) é o mês seguinte
  return new Date(Date.UTC(year, month, 1 + MEMBER_GRACE_DAYS))
}

/** Último dia em que uma adesão que acaba em `endIso` ainda conta: "7 de fevereiro". */
export const memberLastDay = (endIso: string, options: Intl.DateTimeFormatOptions = {}) =>
  new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', ...options, timeZone: 'UTC' }).format(memberGraceEnd(endIso).getTime() - 1)

/** Quando acabou a cortesia desta conta, para o pop-up que avisa o streamer (null: não há nada a avisar). */
export function endedCourtesy(row: StatusRow | null | undefined, now = Date.now()) {
  return row && courtesyExpired(row, now) ? row.current_period_end ?? null : null
}

/** É membro com esta subscrição? Adesão ou cortesia ativas, ou acabadas há pouco (até 7 dias depois do fim desse mês). */
export function isMemberRow(row: StatusRow | null | undefined, now = Date.now()): boolean {
  if (isActive(row, now)) return true
  if (!row?.current_period_end || !(row.status === 'canceled' || courtesyExpired(row, now))) return false
  return now < memberGraceEnd(row.current_period_end).getTime()
}

/** É membro (adesão anual ativa, ou acesso de cortesia)? Os membros não pagam a taxa do farmerrr sobre os prémios. */
export async function isMember(profileId: string) {
  return isMemberRow(await getSubscription(profileId))
}

/** O dono deste creator é membro? */
export async function creatorIsMember(creatorId: string) {
  const { data: creator } = await createAdminClient().from('creators').select('owner_id').eq('id', creatorId).maybeSingle()
  return creator?.owner_id ? isMember(creator.owner_id) : false
}

const statusOf = (status: Stripe.Subscription.Status): SubscriptionStatus =>
  status === 'trialing' || status === 'active' || status === 'past_due' ? status
    : status === 'incomplete' ? 'incomplete' : 'canceled' // unpaid, incomplete_expired, paused, canceled

const iso = (seconds: number | null | undefined) => seconds ? new Date(seconds * 1000).toISOString() : null

/** Copia o estado de uma subscrição do Stripe para a nossa base de dados (fonte de verdade: o Stripe). */
export async function saveSubscription(subscription: Stripe.Subscription) {
  const db = createAdminClient()
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id
  let profileId: string | undefined = subscription.metadata?.profile_id
  if (!profileId) {
    const { data } = await db.from('subscriptions').select('profile_id').eq('stripe_customer_id', customerId).maybeSingle()
    profileId = data?.profile_id
  }
  if (!profileId) throw new Error(`Subscrição ${subscription.id} sem perfil associado.`)
  // Uma subscrição antiga (já substituída) não pode apagar o estado da atual.
  const { data: current } = await db.from('subscriptions').select('stripe_subscription_id,status').eq('profile_id', profileId).maybeSingle()
  if (current?.stripe_subscription_id && current.stripe_subscription_id !== subscription.id && isActive(current)
    && !ACTIVE_STATUSES.includes(statusOf(subscription.status))) return
  const price = subscription.items.data[0]?.price.id
  const { error } = await db.from('subscriptions').upsert({
    profile_id: profileId, stripe_customer_id: customerId, stripe_subscription_id: subscription.id,
    status: statusOf(subscription.status),
    plan: price === yearlyPrice() ? 'yearly' : 'creator',
    trial_ends_at: iso(subscription.trial_end), current_period_end: iso(subscription.current_period_end),
  }, { onConflict: 'profile_id' })
  if (error) throw error
}
