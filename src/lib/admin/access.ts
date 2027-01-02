import 'server-only'
import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/lib/supabase/server'

/**
 * Contas com acesso a /admin, pelo ID do utilizador no Supabase (e não pelo email, que pode mudar de dono).
 * Está no código de propósito: não há variável nem tabela que, mal configurada, abra a página a mais alguém.
 */
const ADMIN_USER_IDS: ReadonlySet<string> = new Set(['1ce4fa50-9f20-4970-88f1-22e20590a4b7'])

export const isAdminUser = (user: { id: string } | null) => user != null && ADMIN_USER_IDS.has(user.id)

/** Todos os outros, com ou sem sessão, veem o mesmo 404 de uma página que não existe. */
export async function requireAdmin() {
  const user = await getCurrentUser()
  if (!user || !isAdminUser(user)) notFound()
  return user
}
