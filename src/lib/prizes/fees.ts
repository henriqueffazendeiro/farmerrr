/**
 * Taxa do farmerrr sobre os prémios em dinheiro (todos os valores em cêntimos).
 *
 * A percentagem desce com o prémio total do mês (P) e cobre o valor que o farmerrr fica (T) mais os custos do
 * Stripe na cobrança: percentagem = (T + 1,75% × P + 0,25 €) / (1,0025 × P), arredondada para cima à décima.
 * Cada vencedor paga essa percentagem do seu prémio, e a cada um descontam-se ainda 2,10 € de processamento do Stripe.
 * Tudo sai do prémio: o streamer nunca paga mais do que o valor do prémio.
 * Membros: sem a parte do farmerrr (T = 0); os custos do Stripe descontam-se da mesma forma.
 */
export const PRIZE_FEES = {
  /** Prémio total mínimo de uma competição (por mês). */
  minPoolCents: 10_000,
  /** Mínimo de cada lugar pago. */
  minPlaceCents: 1_000,
  /**
   * Valor que o farmerrr fica (T), por prémio total: [P, T]. Fixo antes do primeiro ponto e depois do último,
   * linear entre pontos: 10 € até 300 €, de 10 € para 15 € até 500 €, de 15 € para 25 € até 1000 €, 25 € depois.
   */
  target: [[30_000, 1_000], [50_000, 1_500], [100_000, 2_500]] as readonly (readonly [number, number])[],
  /** Custos do Stripe na cobrança. */
  stripeRate: 0.0175,
  stripeFixedCents: 25,
  payoutRate: 0.0025,
  /** Processamento do Stripe descontado a cada vencedor (pagamento pela plataforma). */
  perWinnerCents: 210,
} as const

/** Primeiro mês com a taxa do farmerrr. Nos meses anteriores ninguém a paga, mesmo que os prémios só sejam entregues depois. */
export const FEES_START = '2027-01'

/** Mês sem a taxa do farmerrr (contam só os custos do Stripe, como para os membros)? `periodKey`: 'YYYY-MM'. */
export function feeFreePeriod(periodKey: string) {
  return /^\d{4}-\d{2}$/.test(periodKey) && periodKey < FEES_START
}

/** T: o valor que o farmerrr fica num prémio total de `poolCents`. */
export function targetCents(poolCents: number) {
  const points = PRIZE_FEES.target
  if (poolCents <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [p0, t0] = points[i - 1]
    const [p1, t1] = points[i]
    if (poolCents <= p1) return t0 + (t1 - t0) * (poolCents - p0) / (p1 - p0)
  }
  return points[points.length - 1][1]
}

/** Percentagem (ex.: 12, 5.2) para um prémio total de `poolCents`. Membros: só os custos do Stripe. */
export function feePercent(poolCents: number, { member = false }: { member?: boolean } = {}) {
  if (poolCents <= 0) return 0
  const { stripeRate, stripeFixedCents, payoutRate } = PRIZE_FEES
  const share = ((member ? 0 : targetCents(poolCents)) + stripeRate * poolCents + stripeFixedCents) / ((1 + payoutRate) * poolCents)
  // Arredonda para cima à décima (a tolerância evita que 12,0000000001 passe a 12,1).
  return Math.ceil(share * 1000 - 1e-9) / 10
}

/** Parte de um prémio de `prizeCents` com a percentagem `percent`: taxa, processamento e o que o clipper recebe. */
export function placeShare(prizeCents: number, percent: number) {
  const feeCents = Math.round(prizeCents * percent / 100)
  const stripeCents = PRIZE_FEES.perWinnerCents
  return { prizeCents, feeCents, stripeCents, netCents: Math.max(0, prizeCents - feeCents - stripeCents) }
}

/**
 * Pagamento pela plataforma: a percentagem vem do prémio total do mês (`poolCents`) e aplica-se a cada lugar.
 * `netCents` é o que o clipper recebe — no mínimo, porque na entrega direta recebe o prémio inteiro.
 */
export function prizeBreakdown(poolCents: number, prizesCents: number[], { member = false }: { member?: boolean } = {}) {
  const percent = feePercent(poolCents, { member })
  return { percent, places: prizesCents.map(prize => placeShare(prize, percent)) }
}

/**
 * Entrega direta: só a parte do farmerrr (T), sem os custos do Stripe, em percentagem do prémio total
 * arredondada para cima à décima. Membros: 0.
 */
export function manualFeePercent(poolCents: number, { member = false }: { member?: boolean } = {}) {
  if (member || poolCents <= 0) return 0
  return Math.ceil(targetCents(poolCents) / poolCents * 1000 - 1e-9) / 10
}

/** Entrega direta: a taxa que o streamer paga ao farmerrr (`manualFeePercent` de cada prémio). Membros: 0. */
export function manualFeeCents(poolCents: number, prizesCents: number[], { member = false }: { member?: boolean } = {}) {
  const percent = manualFeePercent(poolCents, { member })
  return prizesCents.reduce((sum, prize) => sum + Math.round(prize * percent / 100), 0)
}

/** O pagamento pela plataforma é possível? Prémio total ≥ 100 € e cada lugar pago ≥ 10 €. */
export function automaticAllowed(poolCents: number, prizesCents: number[]) {
  return poolCents >= PRIZE_FEES.minPoolCents && prizesCents.every(prize => prize >= PRIZE_FEES.minPlaceCents)
}

/** Valida os prémios em dinheiro de uma competição. Sem prémios em dinheiro não há nada a validar. */
export function prizeProblem(prizesCents: number[]): string | null {
  const paid = prizesCents.filter(prize => prize > 0)
  if (!paid.length) return null
  if (paid.some(prize => prize < PRIZE_FEES.minPlaceCents)) return 'Cada lugar com prémio tem de ter pelo menos 10 €.'
  if (paid.reduce((sum, prize) => sum + prize, 0) < PRIZE_FEES.minPoolCents) return 'O prémio total tem de ser de pelo menos 100 €.'
  return null
}

/** Ao criar a página é obrigatório haver prémio: a primeira competição já conta com ele. */
export function newPagePrizeProblem(prizesCents: number[]): string | null {
  return prizesCents.some(prize => prize > 0) ? prizeProblem(prizesCents) : 'Define pelo menos um prémio para continuar. O total mínimo é de 100 €.'
}

/** "12%", "5,2%". */
export const percentLabel = (percent: number) => `${percent.toLocaleString('pt-PT', { maximumFractionDigits: 1 })}%`
