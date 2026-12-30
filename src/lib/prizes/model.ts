import { ALL_TIME } from '@/lib/period'

import { automaticAllowed, manualFeeCents, manualFeePercent, prizeBreakdown } from './fees'

/** Prémios do último período fechado que o streamer ainda não entregou (o retângulo "Entregar prémios"). */
export type DueWinner = { position: number; name: string; username: string | null; discord?: string | null; avatarUrl: string | null; amountCents: number }
/**
 * processing: já foi pago por Multibanco e falta a referência ser paga (não se pode pagar outra vez).
 * fees: a taxa deste período (ver prizeFees); sem ela (ex.: simulação), calcula-se a partir dos vencedores.
 */
export type DuePrize = { periodKey: string; periodName: string; amountCents: number; winners: DueWinner[]; processing?: boolean; fees?: PrizeFees }

/** Taxa de um período: percentagem, o que cada vencedor recebe pela plataforma e a taxa da entrega direta. */
export type PrizeFees = { percent: number; netCents: number[]; manualFeeCents: number; manualPercent: number; automatic: boolean; member: boolean }

/** `poolCents`: o prémio total do mês (todos os lugares definidos), que fixa a percentagem. */
export function prizeFees(poolCents: number, prizesCents: number[], member: boolean): PrizeFees {
  const { percent, places } = prizeBreakdown(poolCents, prizesCents, { member })
  return { percent, member, netCents: places.map(place => place.netCents), automatic: automaticAllowed(poolCents, prizesCents),
    manualFeeCents: manualFeeCents(poolCents, prizesCents, { member }), manualPercent: manualFeePercent(poolCents, { member }) }
}

export type PrizeShare = { position: number; amountCents: number; participantId: string; clipperProfileId: string }

export type PeriodReward = { position: number; amount_cents: number | null }

/**
 * Prémios em vigor num mês: cada cópia vale até ao seu mês, por isso conta a primeira desse mês em diante.
 * Sem nenhuma, os prémios não mudaram desde então e contam os atuais.
 */
export function rewardsForPeriod(snapshots: { period_key: string; rewards: PeriodReward[] }[], current: PeriodReward[], periodKey: string) {
  const [snapshot] = snapshots.filter(row => row.period_key >= periodKey).sort((a, b) => a.period_key < b.period_key ? -1 : 1)
  return snapshot ? snapshot.rewards : current
}

/**
 * Parte de cada clipper: o prémio de cada posição vai para quem acabou nessa posição.
 * Posições sem clipper (menos participantes do que prémios) ficam de fora e não são cobradas.
 */
export function splitPrizes(
  rewards: { position: number; amount_cents: number | null }[],
  ranked: { rank: number | null; participantId: string; clipperProfileId: string }[],
): PrizeShare[] {
  const byRank = new Map(ranked.filter(row => row.rank != null).map(row => [row.rank!, row]))
  return rewards
    .filter(reward => (reward.amount_cents ?? 0) > 0)
    .sort((a, b) => a.position - b.position)
    .flatMap(reward => {
      const winner = byRank.get(reward.position)
      return winner ? [{ position: reward.position, amountCents: reward.amount_cents!, participantId: winner.participantId, clipperProfileId: winner.clipperProfileId }] : []
    })
}

/**
 * Períodos que já terminaram e por isso podem ser pagos:
 * mensal → meses anteriores ao atual; datas fixas → o período único, depois de a competição acabar.
 */
export function closedPeriods(
  lb: { period_mode: string; ends_at: string | null; status: string },
  periodKeys: string[], currentKey: string, now = Date.now(),
): string[] {
  const keys = [...new Set(periodKeys)]
  const ended = lb.status !== 'active' || (lb.ends_at != null && new Date(lb.ends_at).getTime() <= now)
  // Mensal: os meses passados; se a competição já acabou (data de fim), o mês atual também fecha.
  if (lb.period_mode === 'monthly') return keys.filter(key => /^\d{4}-\d{2}$/.test(key) && (key < currentKey || (ended && key === currentKey))).sort().reverse()
  return ended && keys.includes(ALL_TIME) ? [ALL_TIME] : []
}
