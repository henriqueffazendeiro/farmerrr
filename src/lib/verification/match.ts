/**
 * Um clip conta para um streamer quando o texto dele (legenda ou capa) o
 * refere: #wb3nji, @B3NJI, "Benji", "WB3NJI"… Não exige a grafia exata —
 * acentos, maiúsculas, números no lugar de letras (3 → e) e uma letra a mais
 * ou a menos continuam a contar.
 */

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b' }

/** Palavras que aparecem em nomes de canais mas não identificam ninguém. */
const GENERIC = new Set(['clips', 'clip', 'oficial', 'official', 'twitch', 'youtube', 'kick', 'live', 'lives',
  'stream', 'streamer', 'streams', 'company', 'demo', 'gaming', 'games', 'tiktok', 'channel', 'canal'])

const MIN_NAME = 4

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Minúsculas, sem acentos, números como letras e só letras/números. */
export function normalize(text: string): string {
  return fold(text).replace(/[0-9]/g, d => LEET[d] ?? d).replace(/[^a-z0-9]/g, '')
}

function variants(raw: string): string[] {
  const base = fold(raw).trim()
  if (!base) return []
  // "b3nji3311" e "NIVEK_o7" → o nome sem o número de série no fim.
  const trimmed = base.replace(/[\s._-]+$/, '').replace(/[\s._-]+[a-z]?[0-9]+$/, '').replace(/[0-9]+$/, '')
  const parts = base.split(/[\s._-]+/).filter(part => part.length >= 5 && !GENERIC.has(part))
  return [base, trimmed, ...parts]
}

/** Todas as formas por que um streamer pode ser referido, já normalizadas. */
export function streamerNames(sources: (string | null | undefined)[]): string[] {
  const names = new Set<string>()
  for (const source of sources) {
    if (!source) continue
    for (const variant of variants(source)) {
      const name = normalize(variant)
      if (name.length >= MIN_NAME && !GENERIC.has(name)) names.add(name)
    }
  }
  return [...names]
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]
}

function tokenMatches(token: string, name: string): boolean {
  if (token.includes(name)) return true
  // "benji" dentro de "wbenji": quase o nome inteiro.
  if (name.includes(token) && token.length >= Math.max(MIN_NAME + 1, name.length - 2)) return true
  const tolerance = name.length >= 8 ? 2 : name.length >= 5 ? 1 : 0
  return tolerance > 0 && distance(token, name) <= tolerance
}

/** O texto refere algum dos nomes? */
export function mentionsStreamer(text: string | null | undefined, names: string[]): boolean {
  if (!text || names.length === 0) return false
  const joined = normalize(text)
  if (names.some(name => name.length >= 5 && joined.includes(name))) return true
  const tokens = text.split(/[^\p{L}\p{N}]+/u).map(normalize).filter(token => token.length >= MIN_NAME)
  return tokens.some(token => names.some(name => tokenMatches(token, name)))
}
