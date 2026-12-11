/** Ícones ao estilo da app do TikTok, para os cartões de estatísticas (mesma assinatura que os do lucide: `size`). */
type IconProps = { size?: number }

/** Visualizações: o play do TikTok, a branco. */
export function TikTokPlay({ size = 18 }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="M15 10.6v26.8c0 1.6 1.7 2.5 3 1.7l21.1-13.4a2 2 0 0 0 0-3.4L18 8.9c-1.3-.8-3 .1-3 1.7Z" stroke="#fff" strokeWidth="4.5" strokeLinejoin="round" />
  </svg>
}

/** Clips publicados: a seta de partilhar do TikTok, a branco. */
export function TikTokShare({ size = 18 }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path fillRule="evenodd" clipRule="evenodd" fill="#fff" d="M25.8 10.3085C25.8 9.04248 27.3162 8.39262 28.233 9.26572L42.1847 22.5524C43.4124 23.7216 43.3695 25.6932 42.092 26.8079L28.1867 38.9414C27.2552 39.7542 25.8 39.0926 25.8 37.8564V32.3581C25.8 32.3581 10.8695 29.6685 6.08025 38.4593C5.63374 39.2789 3.89328 39.5657 4.24706 35.4764C5.72648 27.9499 8.75001 16.1999 25.8 16.1999V10.3085Z" />
  </svg>
}

/** Likes: o coração do TikTok, a vermelho. */
export function TikTokHeart({ size = 18 }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path fillRule="evenodd" clipRule="evenodd" fill="#FE2C55" d="M15 4.5C21 4.5 24 8.5 24 8.5C24 8.5 27 4.5 33 4.5C40 4.5 45 9.99998 45 17C45 25 38.4622 32.1314 32.5 37.5C28.8191 40.8144 26 43 24 43C22 43 19.101 40.7978 15.5 37.5C9.63898 32.1325 3 25 3 17C3 9.99998 8 4.5 15 4.5Z" />
  </svg>
}

/** Seguidores: o botão de seguir do TikTok (círculo vermelho com +). */
export function TikTokFollow({ size = 18 }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#FE2C55" />
    <path d="M24 14v20M14 24h20" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
  </svg>
}
