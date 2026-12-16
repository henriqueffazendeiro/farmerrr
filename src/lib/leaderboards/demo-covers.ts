/**
 * Imagens de exemplo da streamer-demo e da página inicial: capas do Adin Ross (canal Adin Live no YouTube, TikTok @adinross e
 * @adin_clip), guardadas em public/demo. Só para demonstração, nunca em páginas reais. Sem 'server-only': a página inicial também usa.
 */
export const LIVE_COVERS = ['Os carros mais raros do GTA 6', 'A missão mais difícil do GTA 6', 'Primeira vez no GTA 6', '6 estrelas no GTA 6',
  'Quase perdemos o Jason', 'O desafio dos 50 mil', 'Aprender sumo', 'Concurso de máscaras', 'Casa cheia', 'Jantar em direto']
  .map((title, index) => ({ title, image: `/demo/cinema/live-${index + 1}.webp` }))

export const CLIP_COVERS = [
  ...Array.from({ length: 10 }, (_, index) => `/demo/clips/clip-${index + 1}.webp`),
  ...Array.from({ length: 6 }, (_, index) => `/demo/cinema/clip-${index + 1}.webp`),
]
