import { NextResponse, type NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/supabase/server'
import { saveSubscription, stripe } from '@/lib/billing/stripe'
import { settlePrizeCheckout } from '@/lib/prizes/payments'

export const dynamic = 'force-dynamic'

/**
 * Regresso do Checkout: grava logo o estado da adesão de membro ou do pagamento de prémios / taxa
 * (o webhook pode chegar uns segundos depois).
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const next = url.searchParams.get('seguinte') || '/dashboard'
  const destination = new URL(next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard', url.origin)
  const sessionId = url.searchParams.get('session_id')
  const user = await getCurrentUser()
  if (user && sessionId?.startsWith('cs_')) {
    try {
      const session = await stripe().checkout.sessions.retrieve(sessionId, { expand: ['subscription'] })
      const prize = session.client_reference_id === user.id ? await settlePrizeCheckout(session) : null
      if (prize) destination.searchParams.set('premios', prize === 'paid' ? 'pago' : prize === 'delivered' ? 'entregue' : prize === 'refunded' ? 'duplicado' : 'processando')
      else if (session.client_reference_id === user.id && session.subscription && typeof session.subscription !== 'string') {
        await saveSubscription(session.subscription)
        revalidatePath('/', 'layout')
        destination.searchParams.set('subscricao', 'ativa')
      }
    } catch (error) { console.error('[stripe retorno]', error instanceof Error ? error.message : error) }
  }
  return NextResponse.redirect(destination)
}
