// Coroa de louros desenhada pelo Henrique (coroa.html). Só o ramo esquerdo está aqui; o direito é o espelho em x = 450.
// O caule e os pés das folhas são uma linha; as folhas são amêndoas com contorno.
const STEM = 'M326.9 65.7 C323.7 68.1 313.6 75.1 307.9 79.7 C302.2 84.4 302.8 82.8 292.9 93.7 C283.0 104.7 259.5 126.1 248.7 145.4 C237.8 164.7 229.6 187.1 227.9 209.5 C226.2 231.9 229.6 257.4 238.5 279.7 C247.3 302.1 262.1 325.3 280.9 343.5 C299.7 361.8 331.5 379.6 351.3 389.3 C371.2 399.1 383.6 397.7 400.0 402.0 C416.4 406.3 437.3 411.0 450.0 415.0 C462.7 419.0 469.0 421.2 476.0 426.0 C483.0 430.8 489.3 441.0 492.0 444.0 M292.9 93.7 C291.6 92.4 286.2 87.0 284.9 85.7 M292.9 93.7 C294.2 95.1 299.6 100.5 301.0 101.8 M248.7 145.4 C246.6 144.4 238.1 140.2 236.0 139.1 M248.7 145.4 C250.8 146.5 259.2 150.6 261.3 151.7 M227.9 209.5 C225.7 209.2 217.0 208.0 214.8 207.7 M227.9 209.5 C230.0 209.8 238.8 211.0 240.9 211.3 M238.5 279.7 C236.5 280.2 228.8 282.0 226.8 282.4 M238.5 279.7 C240.4 279.3 248.2 277.5 250.1 277.1 M280.9 343.5 C279.3 344.4 272.7 348.0 271.0 348.9 M280.9 343.5 C282.6 342.6 289.1 339.1 290.8 338.2 M351.3 389.3 C350.5 390.4 347.2 394.9 346.4 396.0 M351.3 389.3 C352.2 388.2 355.5 383.8 356.3 382.7'
const LEAVES = [
  { x: 283.4, y: 90.4, r: -72.5, d: 'M0 0C6.1 -18.6 37.5 -18.6 50.6 0C37.5 18.6 6.1 18.6 0 0Z' },
  { x: 296.0, y: 102.5, r: -7.8, d: 'M0 0C6.5 -18.1 40.0 -18.1 54.0 0C40.0 18.1 6.5 18.1 0 0Z' },
  { x: 236.6, y: 144.1, r: -96.4, d: 'M0 0C7.0 -22.2 43.4 -22.2 58.7 0C43.4 22.2 7.0 22.2 0 0Z' },
  { x: 256.6, y: 153.4, r: -20.5, d: 'M0 0C7.1 -19.1 43.7 -19.1 59.0 0C43.7 19.1 7.1 19.1 0 0Z' },
  { x: 217.5, y: 211.9, r: -123.0, d: 'M0 0C7.7 -22.9 47.2 -22.9 63.8 0C47.2 22.9 7.7 22.9 0 0Z' },
  { x: 236.9, y: 214.2, r: -36.5, d: 'M0 0C7.6 -21.1 47.1 -21.1 63.7 0C47.1 21.1 7.6 21.1 0 0Z' },
  { x: 230.9, y: 285.3, r: -145.7, d: 'M0 0C8.9 -24.8 54.9 -24.8 74.2 0C54.9 24.8 8.9 24.8 0 0Z' },
  { x: 247.6, y: 281.4, r: -60.1, d: 'M0 0C7.7 -24.0 47.4 -24.0 64.0 0C47.4 24.0 7.7 24.0 0 0Z' },
  { x: 275.8, y: 350.3, r: -164.2, d: 'M0 0C10.2 -27.8 62.6 -27.8 84.7 0C62.6 27.8 10.2 27.8 0 0Z' },
  { x: 290.3, y: 343.1, r: -84.3, d: 'M0 0C8.8 -26.9 54.5 -26.9 73.6 0C54.5 26.9 8.8 26.9 0 0Z' },
  { x: 351.4, y: 395.7, r: 176.4, d: 'M0 0C11.6 -31.0 71.8 -31.0 97.0 0C71.8 31.0 11.6 31.0 0 0Z' },
  { x: 357.6, y: 387.5, r: -104.9, d: 'M0 0C10.0 -30.4 61.6 -30.4 83.3 0C61.6 30.4 10.0 30.4 0 0Z' },
]

/**
 * Coroa de louros usada no ranking, no pódio e no clip mais visto.
 * As folhas têm a cor de `color` (currentColor); o contorno e o caule usam a variável CSS --laurel-edge
 * (por omissão a mesma cor das folhas).
 */
export function Laurel({ className }: { className?: string }) {
  return <svg viewBox="139 13 622 457" className={className} aria-hidden focusable="false">
    {[false, true].map(mirror => <g key={String(mirror)} transform={mirror ? 'translate(900 0) scale(-1 1)' : undefined}>
      <path d={STEM} fill="none" stroke="var(--laurel-edge, currentColor)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <g fill="currentColor" stroke="var(--laurel-edge, currentColor)" strokeWidth="8.5" strokeLinejoin="round">
        {LEAVES.map(({ x, y, r, d }, i) => <path key={i} d={d} transform={`translate(${x} ${y}) rotate(${r})`} />)}
      </g>
    </g>)}
  </svg>
}
