import 'server-only'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/db/types'
import { requireSupabasePublic } from '@/lib/config/env'
import { createClient } from './server'

const anonymous = new AsyncLocalStorage<SupabaseClient<Database>>()

/** Cliente para ler dados das páginas: o da sessão do visitante ou, dentro de `remember`, um anónimo. */
export async function readClient(): Promise<SupabaseClient<Database>> {
  return anonymous.getStore() ?? await createClient()
}

type Entry = { expires: number; value: Promise<unknown> }
const entries = new Map<string, Entry>()
const MAX_ENTRIES = 50

/**
 * Guarda na memória da função, durante `ttlMs`, dados públicos iguais para todos os visitantes.
 * As leituras feitas com `readClient` correm sem sessão (só o que a RLS mostra a qualquer pessoa),
 * por isso nada do que é de um utilizador fica guardado para os outros.
 * Se algum pedido à base de dados falhar, o resultado serve só para esta visita.
 */
export function remember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = entries.get(key)
  if (hit && hit.expires > now) return hit.value as Promise<T>

  const { url, anonKey } = requireSupabasePublic()
  let failed = false
  const client = createSupabaseClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        try {
          const response = await fetch(input, init)
          if (!response.ok) failed = true
          return response
        } catch (error) { failed = true; throw error }
      },
    },
  })

  const value = anonymous.run(client, load)
  const entry: Entry = { expires: now + ttlMs, value }
  entries.delete(key)
  entries.set(key, entry)
  const forget = () => { if (entries.get(key) === entry) entries.delete(key) }
  value.then(() => { if (failed) forget() }, forget)

  for (const [other, { expires }] of entries) if (expires <= now) entries.delete(other)
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!)
  return value
}
