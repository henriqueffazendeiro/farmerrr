import type { NextConfig } from 'next'
import { RESERVED_SLUGS, SANDBOX_SLUG } from './src/lib/slug'

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  // Cópia partilhada da página do streamer (ver sharedPage em src/middleware.ts): 5 a 10 minutos na rede da Vercel.
  // Só em pedidos sem nenhum cookie de sessão nem de voto; com eles a resposta é pessoal e nunca se guarda.
  // A streamer-demo é igual para toda a gente: partilha-se sempre (o middleware tira-lhe os cookies).
  // Está aqui porque a Vercel não liga a este cabeçalho quando é o middleware a pô-lo.
  async headers() {
    const personal = ['criada', 'entrou', 'premios', 'valor', 'visao'].map(key => ({ type: 'query' as const, key }))
    const headers = [{ key: 'Vercel-CDN-Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=300' }]
    return [{ source: `/${SANDBOX_SLUG}`, missing: personal, headers }, {
      // Os endereços reservados (/admin, /entrar…) não são páginas de streamers.
      source: `/:slug((?!(?:${[...RESERVED_SLUGS, 'preview', 'convite'].join('|')})$)[a-z0-9][a-z0-9-]{1,38}[a-z0-9])`,
      missing: [
        { type: 'header', key: 'cookie', value: '.*(?:sb-|farmerrr_).*' },
        ...personal,
      ],
      headers,
    }]
  },
  // Keep the local OBS preview free of the development status badge.
  devIndicators: false,
  images: {
    remotePatterns: [
      // Thumbnails e avatares vindos do Supabase Storage
      { protocol: 'https', hostname: '*.supabase.co' },
      // CDN do TikTok (usado só como fallback — ver ARQUITETURA.md §6.5)
      { protocol: 'https', hostname: '*.tiktokcdn.com' },
      { protocol: 'https', hostname: '*.tiktokcdn-us.com' },
    ],
  },
}

export default nextConfig
