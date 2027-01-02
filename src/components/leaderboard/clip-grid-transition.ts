/** Começa com as últimas partículas ainda no ar (ver REVEAL_MS em disintegrate.ts). */
const DELAY_MS = 150
const FADE_MS = 420
const MOVE_MS = 700

type Card = { element: HTMLElement; rect: DOMRect }

/**
 * Saída suave de um cartão das listas de clips. Chama-se antes de ele sair da página, para guardar onde estava cada um;
 * a função devolvida chama-se logo a seguir: o cartão desvanece-se e os outros deslizam para os lugares novos.
 */
export function captureClipCards(removedId: string): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}
  const near = (rect: DOMRect) => rect.bottom > -window.innerHeight && rect.top < window.innerHeight * 2
  const cards: Card[] = [...document.querySelectorAll<HTMLElement>('[data-clip-id]')]
    .map(element => ({ element, rect: element.getBoundingClientRect() })).filter(card => near(card.rect))
  const leaving = cards.filter(card => card.element.dataset.clipId === removedId)
    .map(card => ({ ...card, grid: card.element.parentElement, copy: card.element.cloneNode(true) as HTMLElement }))

  return () => {
    for (const { element, rect } of cards) {
      if (!element.isConnected) continue
      const now = element.getBoundingClientRect()
      const x = rect.left - now.left, y = rect.top - now.top
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue
      element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
        { duration: MOVE_MS, delay: DELAY_MS + FADE_MS * .5, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' })
    }
    // O cartão já saiu da página: uma cópia, no mesmo sítio, é que se desvanece.
    for (const { element, rect, grid, copy } of leaving) {
      if (element.isConnected || !grid?.isConnected) continue
      const origin = grid.getBoundingClientRect()
      grid.style.position = 'relative'
      copy.removeAttribute('data-clip-id')
      copy.setAttribute('aria-hidden', 'true')
      copy.inert = true
      Object.assign(copy.style, { position: 'absolute', left: `${rect.left - origin.left}px`, top: `${rect.top - origin.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, pointerEvents: 'none' })
      grid.append(copy)
      copy.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'scale(.92)', filter: 'blur(6px)' }],
        { duration: FADE_MS, delay: DELAY_MS, easing: 'ease-in-out', fill: 'both' }).finished.catch(() => {}).finally(() => copy.remove())
    }
  }
}
