import 'server-only'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

/** Guardado ao abrir /convite/<código>; gasto quando a conta é criada ou no fim do onboarding. */
export const INVITE_COOKIE = 'farmerrr_convite'
export const INVITE_CODE = /^[A-Z0-9]{6,32}$/

/**
 * Se este browser abriu um link de convite válido, dá à conta acesso de cortesia (página grátis, sem Checkout)
 * e marca o convite como usado. Devolve true se a conta ficou com acesso gratuito.
 */
export async function redeemInvite(profileId: string) {
  const jar = await cookies()
  const code = jar.get(INVITE_COOKIE)?.value
  if (!code || !INVITE_CODE.test(code)) return false
  const db = createAdminClient()
  const { data: claimed } = await db.from('courtesy_invites').update({ used_by: profileId, used_at: new Date().toISOString() })
    .eq('code', code).is('used_at', null).select('code').maybeSingle()
  // Já gasto por esta mesma conta (ex.: no registo, e agora no onboarding) também conta.
  const mine = claimed ?? (await db.from('courtesy_invites').select('code').eq('code', code).eq('used_by', profileId).maybeSingle()).data
  if (!mine) { jar.delete(INVITE_COOKIE); return false }
  const { error } = await db.from('subscriptions').upsert({ profile_id: profileId, status: 'active', plan: 'cortesia', current_period_end: null }, { onConflict: 'profile_id' })
  if (error) { console.error('[convite]', error.message); return false }
  jar.delete(INVITE_COOKIE)
  return true
}
