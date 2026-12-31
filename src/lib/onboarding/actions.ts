'use server'

import { getCurrentUser } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizeStreamChannel } from '@/lib/streams/public-input'
import { readPublicChannel } from '@/lib/streams/public-provider'
import { trackingRateKey } from '@/lib/auth/rate-key'
import { onboardingSchema, startDateProblem, type OnboardingInput } from './schema'
import { redeemInvite } from '@/lib/billing/invites'
import { createOnboardingPage, existingPageSlug } from './create'

export type OnboardingResult = { error?: string; slug?: string; notice?: string }

/** A plataforma é gratuita: a página é criada logo. */
export async function finishOnboarding(input: OnboardingInput): Promise<OnboardingResult> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Inicia sessão para criar a tua página.' }
  const parsed = onboardingSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Confirma os dados.' }
  const values = parsed.data
  const startProblem = startDateProblem(values.startsAt)
  if (startProblem) return { error: startProblem }
  try {
    const url = normalizeStreamChannel(values.platform, values.channel)
    const { data: allowed, error: budgetError } = await createAdminClient().rpc('consume_public_tracking_attempt', { p_key: trackingRateKey(`onboarding:${user.id}`) })
    if (budgetError || !allowed) return { error: 'Não foi possível continuar agora. Tenta novamente mais tarde.' }
    const existing = await existingPageSlug(user.id)
    if (existing) return { slug: existing }
    const snapshot = await readPublicChannel(values.platform, url, { history: true })
    // Com um link de convite aberto neste browser, a conta fica com acesso de cortesia (conta como membro).
    await redeemInvite(user.id)
    return await createOnboardingPage(user, values, snapshot)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return { error: /^(Introduz |O URL |Não foi possível consultar|A plataforma devolveu|O canal devolvido)/.test(message)
      ? message : 'Não foi possível concluir. Os teus dados foram mantidos; tenta novamente.' }
  }
}
