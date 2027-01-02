import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMockMode } from '@/lib/providers/registry'
import { SHORTEST_WAIT_MS } from '@/lib/sync/cadence'

/**
 * O clipper abriu a página dele: se a conta não é lida há mais de meia hora, passa à frente na fila.
 * Assim quem volta a publicar depois de uma pausa não espera pela próxima leitura (ver cadence.ts).
 */
export async function syncOnVisit(clipperProfileId: string): Promise<void> {
  if (isMockMode()) return
  const db = createAdminClient()
  const { data, error } = await db.from('social_accounts').select('id')
    .eq('clipper_profile_id', clipperProfileId).eq('status', 'connected')
    .lt('last_discovered_at', new Date(Date.now() - SHORTEST_WAIT_MS).toISOString())
  if (error) throw error
  for (const account of data ?? []) {
    // Não duplica: se já estiver na fila, fica como está.
    const { error: queueError } = await db.rpc('enqueue_sync_job', { p_social_account_id: account.id, p_kind: 'discover', p_priority: 10 })
    if (queueError) throw queueError
  }
}
