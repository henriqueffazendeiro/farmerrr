import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CircleCheck } from 'lucide-react'
import { Container } from '@/components/ui/container'
import { getCurrentUser } from '@/lib/supabase/server'
import { getMyCreator, getMyLeaderboard } from '@/lib/db/queries'
import { billingConfigured, getSubscription, isActive, isMemberRow, memberGraceEnd } from '@/lib/billing/stripe'
import { openBillingPortal } from '@/lib/billing/actions'
import { checkoutUrl } from '@/lib/billing/checkout'

export const metadata: Metadata = { title: 'Subscrição', robots: { index: false, follow: false } }

/**
 * Encaminhamento da adesão de membro (a plataforma é gratuita; ser membro tira a taxa do farmerrr sobre os prémios):
 * - acesso de cortesia → aviso "Membro";  - adesão paga → portal do Stripe;
 * - sem adesão → Checkout do Stripe (plano anual).
 */
export default async function SubscriptionPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/entrar?seguinte=/dashboard')
  const [subscription, creator] = await Promise.all([getSubscription(user.id), getMyCreator()])
  const leaderboard = creator ? await getMyLeaderboard(creator.id) : null
  const active = isActive(subscription)
  if (isMemberRow(subscription) && subscription?.plan === 'cortesia') return <Container className="pt-10 pb-32 sm:pt-14">
    <Link href={leaderboard ? `/${leaderboard.slug}` : '/dashboard'} className="mb-6 inline-flex items-center gap-1.5 text-sm text-fg-muted transition-colors hover:text-fg">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />Voltar
    </Link>
    <div className="flex flex-wrap items-center gap-3 rounded-xs border border-line bg-surface/60 p-6">
      <CircleCheck className="h-5 w-5 text-accent" aria-hidden="true" />
      <span className="font-medium">Membro</span>
      <span className="text-sm text-fg-muted">Acesso de membro gratuito{subscription.current_period_end ? ` até ${new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Lisbon' }).format(new Date(memberGraceEnd(subscription.current_period_end).getTime() - 1))}` : ''}: não pagas a taxa do farmerrr sobre os prémios.</span>
    </div>
  </Container>
  if (active && subscription?.stripe_subscription_id) await openBillingPortal()
  const page = leaderboard ? `/${leaderboard.slug}` : '/dashboard'
  if (active || !billingConfigured()) redirect(page)
  redirect(await checkoutUrl({ userId: user.id, email: user.email, next: page, cancel: page }))
}
