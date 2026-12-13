import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import LeaderboardLoading from '@/app/(public)/[slug]/loading'

export const metadata: Metadata = { title: 'Bancada do loading', robots: { index: false, follow: false } }

/**
 * Só em desenvolvimento: o loading da página do streamer (src/app/(public)/[slug]/loading.tsx) parado no ecrã,
 * para se trabalhar nele sem ter de apanhar o carregamento verdadeiro.
 */
export default function LoadingWorkbenchPage() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <LeaderboardLoading />
}
