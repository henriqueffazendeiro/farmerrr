const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** O agendador corre de 5 em 5 minutos e a hora da última leitura é a do fim do trabalho: daí a margem. */
const MARGIN = 5 * MINUTE

/** Até onde é preciso olhar para saber se um clipper tem publicado. */
export const ACTIVITY_WINDOW_MS = 7 * DAY

/** Uma conta nunca se lê mais vezes do que isto. */
export const SHORTEST_WAIT_MS = 30 * MINUTE - MARGIN

/** Fim do mês (com folga para qualquer fuso horário): o ranking vai fechar e decide os prémios, por isso lê-se tudo a 30 minutos. */
const closingMonth = (now: number) => new Date(now + 14 * HOUR).getUTCMonth() !== new Date(now - 14 * HOUR).getUTCMonth()

/**
 * O TikTok não avisa quando alguém publica: é preciso ir ver. Quem tem publicado lê-se de 30 em 30 minutos;
 * quem está parado há mais de 2 dias, de 2 em 2 horas; há mais de 7 dias, de 6 em 6 horas.
 * `activeAt`: o clip mais recente ou a entrada no site (quem acabou de se inscrever conta como ativo).
 */
export function discoverWaitMs(activeAt: number, now: number): number {
  const idle = now - activeAt
  if (idle <= 2 * DAY || closingMonth(now)) return SHORTEST_WAIT_MS
  return (idle <= ACTIVITY_WINDOW_MS ? 2 * HOUR : 6 * HOUR) - MARGIN
}
