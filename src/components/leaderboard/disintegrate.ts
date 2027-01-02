/** A capa aparece por cima do vídeo (o TikTok corre num iframe, que não se pode desenhar) e só depois se desfaz. */
const COVER_MS = 140
/** Tempo que a linha de desintegração leva a descer do topo ao fundo. */
const SWEEP_MS = 850
/** Diferença máxima entre quadradinhos vizinhos: a linha fica irregular, e não direita. */
const JITTER_MS = 260
const LIFE_MS = 900
const TOTAL_MS = COVER_MS + SWEEP_MS + JITTER_MS + LIFE_MS
/** Quase no fim, já só com as últimas partículas no ar, é que surge o clip seguinte. */
const REVEAL_MS = TOTAL_MS - 550
const REVEAL_FADE_MS = 500

function loadImage(src: string | null) {
  return new Promise<HTMLImageElement | null>(resolve => {
    if (!src) { resolve(null); return }
    const image = new Image()
    const timer = setTimeout(() => resolve(null), 1000)
    image.onload = () => { clearTimeout(timer); resolve(image) }
    image.onerror = () => { clearTimeout(timer); resolve(null) }
    image.src = src
  })
}

/** A capa recortada ao tamanho do vídeo (como object-fit: cover), com os mesmos cantos. */
function paintCover(image: HTMLImageElement | null, width: number, height: number, radius: number, scale: number) {
  const cover = document.createElement('canvas')
  cover.width = Math.round(width * scale); cover.height = Math.round(height * scale)
  const context = cover.getContext('2d')
  if (!context) return null
  context.scale(scale, scale)
  context.beginPath(); context.roundRect(0, 0, width, height, radius); context.clip()
  context.fillStyle = '#2b2b33'; context.fillRect(0, 0, width, height)
  if (image?.naturalWidth) {
    const zoom = Math.max(width / image.naturalWidth, height / image.naturalHeight)
    const w = image.naturalWidth * zoom, h = image.naturalHeight * zoom
    context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
  }
  return cover
}

/**
 * Desfaz o vídeo aberto em partículas que sobem. Acaba quando a última desaparece.
 * Enquanto se desfaz não há nada por trás. `onReveal`: o efeito está quase a acabar, é a altura de trocar para o clip seguinte.
 * Sem vídeo aberto, sem suporte do browser ou com "reduzir movimento" ligado, acaba logo.
 */
export async function disintegratePlayer(thumbnail: string | null, onReveal: () => void): Promise<void> {
  const frame = document.querySelector<HTMLElement>('[data-player-frame]')
  if (!frame || !('showPopover' in HTMLElement.prototype) || !('roundRect' in CanvasRenderingContext2D.prototype)
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // Até o efeito acabar os botões não respondem (para não eliminar o seguinte sem querer), e o som para.
  const player = frame.parentElement
  if (player) player.inert = true
  frame.querySelector('iframe')?.contentWindow?.postMessage({ type: 'pause', 'x-tiktok-player': true }, 'https://www.tiktok.com')

  const image = await loadImage(thumbnail)
  const { left, top, width, height } = frame.getBoundingClientRect()
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const cover = width && height ? paintCover(image, width, height, parseFloat(getComputedStyle(frame).borderRadius) || 0, scale) : null
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!cover || !context) { if (player) player.inert = false; return }
  canvas.width = Math.round(window.innerWidth * scale); canvas.height = Math.round(window.innerHeight * scale)
  canvas.setAttribute('aria-hidden', 'true')
  // Popover: a única forma de ficar por cima dos pop-ups abertos com showModal().
  canvas.popover = 'manual'
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;pointer-events:none'
  document.body.append(canvas)
  canvas.showPopover()

  const size = Math.max(5, Math.sqrt(width * height / 7000))
  const columns = Math.ceil(width / size), rows = Math.ceil(height / size)
  const particles = Array.from({ length: columns * rows }, (_, index) => {
    const x = (index % columns) * size, y = Math.floor(index / columns) * size
    return { x, y, start: COVER_MS + (y / height) * SWEEP_MS + Math.random() * JITTER_MS,
      life: LIFE_MS * (.55 + Math.random() * .45), rise: 120 + Math.random() * 320, drift: (Math.random() - .5) * 130, sway: Math.random() * Math.PI * 2 }
  })

  await new Promise<void>(resolve => {
    let request = 0
    let revealed = false
    // Se o separador ficar escondido, o browser para a animação: acaba na mesma.
    const timer = setTimeout(finish, TOTAL_MS + 800)
    function reveal() {
      revealed = true
      onReveal()
      frame!.style.opacity = ''
      frame!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: REVEAL_FADE_MS, easing: 'ease-out' })
    }
    function release() {
      if (!player) return
      player.inert = false
      if (player.isConnected && !player.contains(document.activeElement)) player.querySelector<HTMLElement>('[aria-label="Fechar vídeo"]')?.focus({ preventScroll: true })
    }
    function finish() { if (!revealed) reveal(); release(); clearTimeout(timer); cancelAnimationFrame(request); resolve() }
    let began: number | null = null
    function draw(now: number) {
      began ??= now
      const time = now - began
      context!.setTransform(scale, 0, 0, scale, 0, 0)
      context!.clearRect(0, 0, window.innerWidth, window.innerHeight)
      if (time < COVER_MS) {
        context!.globalAlpha = time / COVER_MS
        context!.drawImage(cover!, left, top, width, height)
      } else {
        if (!revealed) frame!.style.opacity = '0'
        if (!revealed && time >= REVEAL_MS) reveal()
        // As filas onde a linha ainda não chegou desenham-se de uma vez; só o resto vai quadradinho a quadradinho.
        const firstWhole = Math.min(rows, Math.max(0, Math.ceil((time - COVER_MS) / SWEEP_MS * height / size)))
        const wholeTop = firstWhole * size
        context!.globalAlpha = 1
        if (wholeTop < height) context!.drawImage(cover!, 0, wholeTop * scale, cover!.width, cover!.height - wholeTop * scale, left, top + wholeTop, width, height - wholeTop)
        for (let index = 0; index < firstWhole * columns; index++) {
          const particle = particles[index]
          const progress = Math.max(0, (time - particle.start) / particle.life)
          if (progress >= 1) continue
          const moved = progress * progress * (1.6 - .6 * progress)
          const side = size * (1 - progress * .65)
          // Uma folga mínima evita riscos entre quadradinhos ainda parados.
          const extra = progress === 0 ? .5 : 0
          context!.globalAlpha = 1 - progress * progress
          context!.drawImage(cover!, particle.x * scale, particle.y * scale, size * scale, size * scale,
            left + particle.x + particle.drift * moved + Math.sin(particle.sway + progress * 5) * 10 * progress,
            top + particle.y - particle.rise * moved, side + extra, side + extra)
        }
      }
      if (time >= TOTAL_MS) finish()
      else request = requestAnimationFrame(draw)
    }
    request = requestAnimationFrame(draw)
  })
  canvas.remove()
}
