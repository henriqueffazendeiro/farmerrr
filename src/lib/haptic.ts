/**
 * Vibração curta (só para sentir que algo mudou; 20 ms no Android).
 * Android: navigator.vibrate. iPhone (Safari não tem vibrate): alternar um interruptor nativo escondido
 * (<input type="checkbox" switch>, iOS 18+) dá o toque háptico do sistema. Noutros sítios não faz nada.
 */
let iosSwitch: HTMLLabelElement | null = null

export function haptic() {
  if (typeof window === 'undefined') return
  if (typeof navigator.vibrate === 'function') { navigator.vibrate(20); return }
  if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) return
  if (!iosSwitch) {
    iosSwitch = document.createElement('label')
    iosSwitch.setAttribute('aria-hidden', 'true')
    iosSwitch.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;left:-100px;top:0'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.tabIndex = -1
    iosSwitch.appendChild(input)
    document.body.appendChild(iosSwitch)
  }
  iosSwitch.click()
}
