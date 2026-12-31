import { z } from 'zod'
import { MAX_REWARD_POSITIONS } from '@/lib/leaderboards/reward-positions'
import { newPagePrizeProblem } from '@/lib/prizes/fees'

export const onboardingSchema = z.object({
  // Só há competições mensais automáticas (do dia 1 ao último dia de cada mês). `.catch`: pagamentos antigos ainda em curso.
  period: z.literal('monthly').catch('monthly'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.null().catch(null),
  timezone: z.string().refine(value => {
    try { new Intl.DateTimeFormat('pt-PT', { timeZone: value }); return true } catch { return false }
  }, 'Fuso horário inválido.'),
  platform: z.enum(['youtube', 'twitch', 'kick']),
  channel: z.string().trim().min(1, 'Indica a tua conta.').max(200),
  rewards: z.array(z.object({
    position: z.number().int().min(1).max(MAX_REWARD_POSITIONS),
    amountCents: z.number().int().min(1).max(100000000),
  })).max(MAX_REWARD_POSITIONS).refine(rewards => new Set(rewards.map(reward => reward.position)).size === rewards.length,
    'Cada lugar só pode ter um prémio.')
    // Obrigatório: prémio total mínimo de 100 € e 10 € por lugar pago.
    .superRefine((rewards, ctx) => {
      const problem = newPagePrizeProblem(rewards.map(reward => reward.amountCents))
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem })
    }),
})

const DAY = 86_400_000
/**
 * A competição começa no dia 1 do mês atual ou do seguinte. A folga cobre fusos horários e quem deixa o
 * assistente aberto na passagem do mês. Fora do schema para só valer ao criar a página.
 */
export function startDateProblem(startsAt: string, now = Date.now()): string | null {
  const start = Date.parse(startsAt)
  if (start < now - 33 * DAY) return 'Escolhe um mês de início a partir do atual.'
  if (start > now + 33 * DAY) return 'A competição só pode começar este mês ou no próximo.'
  return null
}

export type OnboardingInput = z.infer<typeof onboardingSchema>
