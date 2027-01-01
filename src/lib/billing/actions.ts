'use server'

import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/supabase/server'
import { publicEnv } from '@/lib/config/env'
import { billingConfigured, getSubscription, isActive, isStaleStripeId, stripe } from './stripe'
import { checkoutUrl } from './checkout'
import { getMyCreator, getMyLeaderboard } from '@/lib/db/queries'
import { createAdminClient } from '@/lib/supabase/admin'

const appUrl = () => (publicEnv.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '')

/** "Tornar-me membro" (pop-up do fim da cortesia): abre o Checkout do Stripe e no fim volta à página do streamer. */
export async function becomeMemberAction() {
  const user = await getCurrentUser()
  // Sem sessão: entra e segue logo para o pagamento.
  if (!user) redirect(`/entrar?seguinte=${encodeURIComponent('/dashboard/subscricao')}`)
  const [current, creator] = await Promise.all([getSubscription(user.id), getMyCreator()])
  const leaderboard = creator ? await getMyLeaderboard(creator.id) : null
  const page = leaderboard ? `/${leaderboard.slug}` : '/dashboard'
  // Já é membro (ex.: aderiu noutro separador): não cobra segunda vez.
  if (isActive(current) || !billingConfigured()) redirect(page)
  redirect(await checkoutUrl({ userId: user.id, email: user.email, next: page, cancel: page }))
}

/**
 * "Gerir subscrição" (membros): abre o portal do Stripe, onde o membro troca o cartão,
 * vê e baixa as faturas e cancela. No fim volta à página dele.
 * Com acesso de cortesia mostra o aviso de acesso gratuito; sem adesão, volta ao painel.
 */
export async function openBillingPortal() {
  const user = await getCurrentUser()
  if (!user) redirect('/entrar?seguinte=/dashboard')
  const current = await getSubscription(user.id)
  if (current?.plan === 'cortesia') redirect('/dashboard/subscricao')
  if (!billingConfigured() || !current?.stripe_customer_id || !current.stripe_subscription_id) redirect('/dashboard')
  let url: string
  try {
    url = (await stripe().billingPortal.sessions.create({ customer: current.stripe_customer_id, locale: 'pt', return_url: `${appUrl()}/dashboard` })).url
  } catch (error) {
    if (!isStaleStripeId(error)) throw error
    // Cliente de teste (ou apagado) não existe no Stripe live: a subscrição antiga deixa de valer
    // e a página de subscrição passa a oferecer ativá-la.
    await createAdminClient().from('subscriptions')
      .update({ stripe_customer_id: null, stripe_subscription_id: null, status: 'canceled' })
      .eq('profile_id', user.id).eq('stripe_customer_id', current.stripe_customer_id)
    redirect('/dashboard/subscricao')
  }
  redirect(url)
}
