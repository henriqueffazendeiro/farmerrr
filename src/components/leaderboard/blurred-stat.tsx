/** Número por revelar: a competição ainda não começou. Desfoca zeros, para nunca parecer um valor verdadeiro. */
export function BlurredStat({ text = '000K' }: { text?: string }) {
  return <span role="img" aria-label="Disponível quando a competição começar">
    <span aria-hidden="true" style={{ display: 'inline-block', filter: 'blur(.32em)', opacity: .7, userSelect: 'none' }}>{text}</span>
  </span>
}
