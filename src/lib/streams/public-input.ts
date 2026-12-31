import type { StreamPlatform } from './model'

const LINK = /^(https?:\/\/|(www\.|m\.)?(youtube\.com|twitch\.tv|kick\.com)(\/|$))/i

export function normalizeStreamChannel(platform: StreamPlatform, input: string): string {
  let value = input.trim().replace(/^@+(?=\S)/, '')
  if (!value || value.length > 200) throw new Error('Introduz o username ou URL do canal.')
  if (LINK.test(value)) {
    if (!/^https?:/i.test(value)) value = `https://${value}`
    const url = new URL(value)
    const hosts = { twitch: ['twitch.tv', 'www.twitch.tv', 'm.twitch.tv'], kick: ['kick.com', 'www.kick.com'], youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com'] }
    if (!hosts[platform].includes(url.hostname) || url.username || url.password || url.port) throw new Error('O URL não corresponde à plataforma selecionada.')
    value = decodeURIComponent(url.pathname).replace(/^\/+|\/+$/g, '')
    if (platform === 'youtube' && /^(watch|playlist|shorts|live|feed|results)(\/|$)/i.test(value)) throw new Error('O URL é de um vídeo. Introduz o link do canal.')
  }
  if (platform === 'youtube') {
    if (/^(channel\/)?UC[\w-]{22}$/.test(value)) return `https://www.youtube.com/channel/${value.replace(/^channel\//, '')}`
    if (/^(c|user)\/[\w.-]+$/.test(value)) return `https://www.youtube.com/${value}`
    // Links copiados de um separador do canal: /@canal/videos, /@canal/streams…
    value = value.replace(/^@([^/]+)\/(featured|videos|shorts|streams|playlists|community|posts|about)$/, '$1').replace(/^@/, '')
    if (!/^[\p{L}\p{N}_.-]{3,30}$/u.test(value)) throw new Error('Introduz o handle ou URL do canal YouTube.')
    return `https://www.youtube.com/@${value}`
  }
  value = value.replace(/^@/, '').toLowerCase()
  if (!(platform === 'twitch' ? /^[a-z0-9_]{1,25}$/ : /^[a-z0-9_-]{1,50}$/).test(value)) throw new Error('Introduz um username válido, sem caminhos de vídeos.')
  return `https://${platform === 'twitch' ? 'www.twitch.tv' : 'kick.com'}/${value}`
}
