export type Poster = {
  /** Cor do fundo e do nome. */
  background: string
  ink: string
  /** Tamanho do nome, em % da largura do cartaz (nomes compridos precisam de menos). */
  nameSize: number
  /**
   * Foto recortada (sem fundo), em public/posters. null: ainda não há, fica a silhueta.
   * `top` e `height`: onde começa e a altura, em % da largura do cartaz. `center`: onde está a cara, em % da largura da foto.
   */
  photo: { src: string; top: number; height: number; center: number } | null
}

/** As competições escolhidas para a página inicial, pelo endereço da página, com o cartaz de cada uma. */
export const POSTERS: Record<string, Poster> = {
  wb3nji: { background: 'var(--color-surface-2)', ink: '#8d8d96', nameSize: 32.5, photo: { src: '/posters/wb3nji.webp', top: 26, height: 95, center: 55 } },
  jogabonitz: { background: 'var(--color-surface-2)', ink: '#8d8d96', nameSize: 21.5, photo: { src: '/posters/jogabonitz.webp', top: 18, height: 102, center: 50 } },
}
