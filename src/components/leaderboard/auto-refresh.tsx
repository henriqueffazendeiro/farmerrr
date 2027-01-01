'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Sem ninguém a mexer na página durante este tempo, deixa de pedir dados novos. */
const IDLE_MS = 15 * 60_000

/**
 * Mantém a página viva durante uma live sem recarregar o browser:
 * pede ao Next para revalidar os dados e o React reconcilia — o que faz as
 * linhas do ranking deslizarem quando alguém troca de posição.
 *
 * Cada atualização gera a página inteira no servidor (é o que mais gasta CPU na
 * Vercel) e os números só mudam com a sincronização, por isso o intervalo é
 * largo e pára nos separadores esquecidos. Quem volta à página com dados
 * antigos recebe-os atualizados logo.
 */
export function AutoRefresh({ seconds = 300 }: { seconds?: number }) {
  const router = useRouter()

  useEffect(() => {
    const interval = seconds * 1000
    let refreshedAt = Date.now()
    let activeAt = Date.now()

    const refreshIfDue = () => {
      const now = Date.now()
      if (document.visibilityState !== 'visible' || now - activeAt > IDLE_MS || now - refreshedAt < interval) return
      refreshedAt = now
      router.refresh()
    }
    const onActivity = () => { activeAt = Date.now(); refreshIfDue() }
    const onVisibility = () => { if (document.visibilityState === 'visible') onActivity() }

    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const
    for (const event of events) window.addEventListener(event, onActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    const id = setInterval(refreshIfDue, Math.min(interval, 30_000))
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const event of events) window.removeEventListener(event, onActivity)
    }
  }, [router, seconds])

  return null
}
