import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { publicEnv, supabaseConfigured } from '@/lib/config/env'
import { RESERVED_SLUGS, SANDBOX_SLUG, SLUG_PATTERN } from '@/lib/slug'

/**
 * Renova a sessão do streamer em cada pedido e protege /dashboard.
 * Se o Supabase ainda não estiver configurado, não faz nada — a parte
 * pública do site continua a funcionar.
 */
export async function middleware(request: NextRequest) {
  const moved = redirectFromOldHost(request)
  if (moved) return moved

  if (!supabaseConfigured) return NextResponse.next()

  const shared = sharedPage(request)
  if (shared) return shared

  // Sem cookies do Supabase não há sessão para renovar: as páginas públicas seguem
  // logo, sem criar o cliente (também os crons, os webhooks e os clippers).
  if (!request.nextUrl.pathname.startsWith('/dashboard') && !request.cookies.getAll().some(({ name }) => name.startsWith('sb-'))) {
    return NextResponse.next()
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL!,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value)
          }
          response = NextResponse.next({ request })
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options)
          }
        },
      },
    },
  )

  // getUser() valida o token no servidor — getSession() não valida.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname

  if (!user && path.startsWith('/dashboard')) {
    const url = request.nextUrl.clone()
    url.pathname = '/entrar'
    url.searchParams.set('seguinte', path)
    return NextResponse.redirect(url)
  }

  if (user && (path === '/entrar' || path === '/registar')) {
    // Quem já tem sessão salta o formulário, mas mantém o destino pedido.
    const seguinte = request.nextUrl.searchParams.get('seguinte')
    const target = seguinte?.startsWith('/') ? seguinte : '/dashboard'
    const url = request.nextUrl.clone()
    // O destino pode trazer parâmetros (ex.: /dashboard/novo?preview=1): caminho e query em separado.
    const destination = new URL(target, request.nextUrl.origin)
    url.search = destination.search
    // "Começar" aponta para /dashboard/novo; quem já tem página vai direto
    // para ela, sem renderizar /dashboard/novo só para voltar a redirecionar.
    const page = destination.pathname === '/dashboard/novo' ? await myLeaderboardPath(supabase, user.id) : null
    url.pathname = page ?? destination.pathname
    if (page) url.search = ''
    return withCookies(NextResponse.redirect(url), response)
  }

  if (user && path === '/dashboard/novo' && request.nextUrl.searchParams.get('preview') !== '1') {
    const leaderboardPath = await myLeaderboardPath(supabase, user.id)
    if (leaderboardPath) {
      const url = request.nextUrl.clone()
      url.pathname = leaderboardPath
      url.search = ''
      return withCookies(NextResponse.redirect(url), response)
    }
  }

  return response
}

/** Mesma escolha que getMyCreator + getMyLeaderboard: criador mais antigo, ranking mais recente. */
async function myLeaderboardPath(supabase: ReturnType<typeof createServerClient>, userId: string) {
  const { data: creator } = await supabase.from('creators').select('id')
    .eq('owner_id', userId).order('created_at', { ascending: true }).limit(1).maybeSingle()
  if (!creator) return null
  const { data: leaderboard } = await supabase.from('leaderboards').select('slug')
    .eq('creator_id', creator.id).order('created_at', { ascending: false }).order('id', { ascending: false })
    .limit(1).maybeSingle()
  return leaderboard?.slug ? `/${leaderboard.slug}` : null
}

/** Parâmetros que mudam o que o servidor mostra a uma pessoa: esses pedidos nunca usam a cópia partilhada. */
const PERSONAL_PARAMS = ['criada', 'entrou', 'premios', 'valor', 'visao']

/**
 * Página de um streamer vista por quem não tem sessão nem votou: é igual para todos, por isso a Vercel guarda uma
 * cópia durante uns minutos e serve-a sem correr a função. Dono, clippers e quem já votou passam ao lado.
 *
 * O `publico=1` interno separa essa cópia do endereço normal, e os cookies são retirados do pedido: a página é
 * gerada sem saber quem a pediu, por isso a cópia nunca pode levar dados de alguém.
 */
function sharedPage(request: NextRequest) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const { pathname, searchParams } = request.nextUrl
  const slug = pathname.slice(1)
  if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) return null
  if (PERSONAL_PARAMS.some(name => searchParams.has(name))) return null
  // Com `publico` escrito à mão também se tiram os cookies: nesse endereço só existe a versão pública.
  // A demonstração não depende de quem a vê: partilha-se também com quem tem sessão (é ela que aparece na página inicial).
  if (slug !== SANDBOX_SLUG && !searchParams.has('publico') && /sb-|farmerrr_/.test(request.headers.get('cookie') ?? '')) return null

  const headers = new Headers(request.headers)
  headers.delete('cookie')
  const url = request.nextUrl.clone()
  url.searchParams.set('publico', '1')
  // O tempo de vida da cópia está em next.config.ts (headers).
  return NextResponse.rewrite(url, { request: { headers } })
}

/** Domínio antigo de produção: tudo o que lá chega segue para o domínio novo. */
const OLD_HOST = 'farmerrr-woad.vercel.app'

/**
 * Leva quem chega ao domínio antigo para o novo, com o mesmo caminho e query
 * (o callback do TikTok traz ?code=&state=, e o cookie de `state` está no novo).
 * Só GET/HEAD: as outras /api (webhooks, crons) continuam a ser servidas aqui,
 * porque quem as chama nem sempre segue redirects.
 */
function redirectFromOldHost(request: NextRequest) {
  if (request.headers.get('host') !== OLD_HOST) return null
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const path = request.nextUrl.pathname
  if (path.startsWith('/api/') && path !== '/api/auth/tiktok/callback' && path !== '/api/auth/tiktok/start') return null
  let target: URL
  try { target = new URL(publicEnv.NEXT_PUBLIC_APP_URL) } catch { return null }
  if (target.host === OLD_HOST) return null
  target.pathname = path
  target.search = request.nextUrl.search
  return NextResponse.redirect(target, 307)
}

/** Um redirect novo perderia os cookies de sessão renovados pelo getUser(). */
function withCookies(redirect: NextResponse, from: NextResponse) {
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}

export const config = {
  matcher: [
    /*
     * Tudo menos ficheiros estáticos, imagens, crons e webhooks (não têm sessão para renovar).
     */
    '/((?!_next/static|_next/image|_vercel/|api/cron/|api/webhooks/|api/demo|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
