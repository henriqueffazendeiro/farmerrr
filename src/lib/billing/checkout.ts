import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicEnv } from '@/lib/config/env'
import { getSubscription, isStaleStripeId, stripe, yearlyPrice } from './stripe'

const appUrl = () => (publicEnv.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
/** Só caminhos internos (evita redirecionar para outro site). */
export const safeNext = (value: unknown, fallback = '/dashboard') => {
  const next = typeof value === 'string' ? value : ''
  return next.startsWith('/') && !next.startsWith('//') ? next : fallback
}

/** Cliente Stripe deste perfil (criado uma vez e guardado). */
async function customerFor(profileId: string, email: string | undefined) {
  const current = await getSubscription(profileId)
  const stale = current?.stripe_customer_id ?? null
  if (stale) {
    // Confirma que o cliente existe neste modo do Stripe (os criados com chaves de teste não existem em live).
    try {
      const existing = await stripe().customers.retrieve(stale)
      if (!existing.deleted) return stale
    } catch (error) {
      if (!isStaleStripeId(error)) throw error
    }
  }
  const customer = await stripe().customers.create({ email, metadata: { profile_id: profileId } },
    { idempotencyKey: `farmerrr-customer-${profileId}${stale ? `-${stale}` : ''}` })
  // Um cliente novo começa sem subscrição: a antiga (de teste ou apagada) deixa de valer.
  const { error } = await createAdminClient().from('subscriptions').upsert(
    { profile_id: profileId, stripe_customer_id: customer.id, ...(stale ? { stripe_subscription_id: null } : {}),
      ...(current?.plan === 'cortesia' ? {} : { status: 'incomplete' as const }) },
    { onConflict: 'profile_id' })
  if (error) throw error
  return customer.id
}

/**
 * URL do Checkout do Stripe para a adesão de membro (plano anual).
 * `next`: para onde voltar depois de pagar. `cancel`: para onde voltar se desistir.
 */
export async function checkoutUrl({ userId, email, next, cancel }: { userId: string; email?: string; next: string; cancel: string }) {
  const customer = await customerFor(userId, email)
  const session = await stripe().checkout.sessions.create({
    mode: 'subscription', customer, client_reference_id: userId, locale: 'pt',
    // Sempre em euros: sem isto o Stripe converte para a moeda local do IP (ex.: libras no Reino Unido).
    adaptive_pricing: { enabled: false },
    line_items: [{ price: yearlyPrice(), quantity: 1 }],
    payment_method_collection: 'always',
    subscription_data: { metadata: { profile_id: userId } },
    success_url: `${appUrl()}/api/stripe/retorno?session_id={CHECKOUT_SESSION_ID}&seguinte=${encodeURIComponent(next)}`,
    cancel_url: `${appUrl()}${cancel}`,
  })
  return session.url!
}
