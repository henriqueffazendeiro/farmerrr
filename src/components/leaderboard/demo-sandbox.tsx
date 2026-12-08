'use client'

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Toast } from '@/components/ui/toast'
import type { LeaderboardState } from '@/lib/leaderboards/actions'
import type { Leaderboard, Reward } from '@/lib/db/types'
import { REWARD_POSITIONS } from '@/lib/leaderboards/reward-positions'

/** O que o visitante mudou na página de demonstração (só no browser, até sair ou atualizar). */
export type DemoEdits = { name?: string; avatar?: string; blurRewards?: boolean; rewards?: Reward[] }

type Sandbox = {
  leaderboard: Leaderboard
  rewards: Reward[]
  avatar: string | null
  save: (state: LeaderboardState, data: FormData) => Promise<LeaderboardState>
  onImage: (url: string) => void
}

const SandboxContext = createContext<Sandbox | null>(null)

/** Dentro da demo, as definições normais (formulário, foto) guardam aqui em vez de no servidor. */
export const useDemoSandbox = () => useContext(SandboxContext)

export const DEMO_BLOCKED = 'Isto é uma demo: esta ação não está disponível.'

/** Lê o formulário das definições como o servidor leria (nome, quantias visíveis ou ocultas, prémios). */
function parse(data: FormData, leaderboard: Leaderboard): DemoEdits | { error: string } {
  const name = String(data.get('name') ?? '').trim()
  if (!name) return { error: 'Escreve o nome da página.' }
  const rewards: Reward[] = []
  for (const position of REWARD_POSITIONS) {
    const raw = String(data.get(`reward-${position}-amount`) ?? '').replace(',', '.').trim()
    if (!raw) continue
    const euros = Number(raw)
    if (!Number.isFinite(euros) || euros < 0) return { error: `O prémio do ${position}.º lugar não é um valor válido.` }
    rewards.push({ id: `demo-reward-${position}`, leaderboard_id: leaderboard.id, position, label: String(data.get(`reward-${position}-label`) ?? '') || null,
      amount_cents: Math.round(euros * 100), currency: 'EUR', created_at: leaderboard.created_at })
  }
  return { name, blurRewards: data.get('blurRewards') === 'true', rewards }
}

/**
 * Envolve as definições normais na demo: o nome, a foto e os prémios guardam-se só no ecrã;
 * qualquer outra ação (pagar, ligar canais, subscrição, terminar sessão, links) mostra um aviso.
 */
export function DemoSandbox({ leaderboard, rewards, avatar, onSave, children }: {
  leaderboard: Leaderboard
  rewards: Reward[]
  avatar: string | null
  onSave: (edits: DemoEdits) => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)

  // Escuta nativa e em captura: corre antes de o React tratar o envio do formulário (ação do servidor), e pára-o.
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const allowed = (target: EventTarget | null) => target instanceof Element && target.closest('[data-demo-allowed]') != null
    const block = (event: Event) => { event.preventDefault(); event.stopPropagation(); setToast({ id: Date.now(), message: DEMO_BLOCKED }) }
    const onSubmit = (event: Event) => { if (!allowed(event.target)) block(event) }
    const onClick = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (link && !allowed(link)) block(event)
    }
    element.addEventListener('submit', onSubmit, true)
    element.addEventListener('click', onClick, true)
    return () => { element.removeEventListener('submit', onSubmit, true); element.removeEventListener('click', onClick, true) }
  }, [])

  const save = async (_state: LeaderboardState, data: FormData): Promise<LeaderboardState> => {
    const edits = parse(data, leaderboard)
    if ('error' in edits) return { error: edits.error }
    onSave(edits)
    return { success: true }
  }

  return <SandboxContext.Provider value={{ leaderboard, rewards, avatar, save, onImage: url => onSave({ avatar: url }) }}>
    <div ref={box}>{children}</div>
    {toast && <Toast key={toast.id} message={toast.message} onDone={() => setToast(null)} />}
  </SandboxContext.Provider>
}
