/** Um retângulo vazio, na cor do loading. */
function Box({ className = '' }: { className?: string }) {
  return <div className={`rounded-[5px] bg-surface/60 ${className}`} />
}

/**
 * Mostrado logo no clique, enquanto o ranking carrega no servidor: as formas da página verdadeira (cabeçalho, contador,
 * cartões, separadores, pódio e tabela) nas mesmas medidas, sem conteúdo.
 */
export default function LeaderboardLoading() {
  return (
    <div role="status" aria-busy="true" aria-label="A carregar competição" className="animate-pulse">
      {/* Cabeçalho: foto, nome e estado à esquerda; os ícones à direita. */}
      <div className="border-b border-[#202023]">
        <div className="mx-auto flex min-h-[84px] max-w-[1100px] items-center gap-3 px-5 py-4 sm:px-8">
          <Box className="size-[42px]" />
          <div className="space-y-2">
            <Box className="h-4 w-28" />
            <Box className="h-2.5 w-16" />
          </div>
          <div className="ml-auto flex gap-2">
            {Array.from({ length: 5 }, (_, i) => <Box key={i} className={`size-[42px] ${i < 3 ? 'max-sm:hidden' : ''}`} />)}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
        {/* Contador: quatro números grandes com a legenda por baixo. */}
        <div className="flex justify-center py-8">
          <div className="mt-4 grid grid-cols-4 gap-4 sm:gap-10">
            {Array.from({ length: 4 }, (_, i) => <div key={i} className="flex flex-col items-center gap-3">
              <Box className="h-14 w-16 sm:h-[86px] sm:w-[100px]" />
              <Box className="h-2 w-8" />
            </div>)}
          </div>
        </div>

        {/* Cartões das estatísticas. */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Box key={i} className="h-[117px]" />)}
        </div>

        {/* Separadores: Este mês · Maior média · De sempre. */}
        <Box className="mt-16 h-[51px]" />

        {/* Pódio: 2.º, 1.º e 3.º, com a foto, o nome e o prémio em cima de cada bloco. */}
        <div className="mt-8 flex items-end justify-center">
          {['h-24', 'h-36', 'h-20'].map((block, i) => (
            <div key={i} className="flex w-[110px] flex-col items-center gap-2 sm:w-[170px]">
              <Box className="size-[50px]" />
              <Box className="h-3 w-20" />
              <Box className="h-5 w-14" />
              <Box className={`mt-2 w-full rounded-none ${block}`} />
            </div>
          ))}
        </div>
        <div className="mt-6 flex justify-center"><Box className="h-9 w-72 max-w-full" /></div>

        {/* Tabela: posição, foto, nome e os números à direita. */}
        <div className="mt-12 pb-16">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="flex h-[53px] items-center gap-3 px-1">
              <Box className="size-7 rounded-full" />
              <Box className="size-8" />
              <Box className="h-3.5 w-32" />
              <div className="ml-auto flex gap-10">
                {Array.from({ length: 5 }, (_, j) => <Box key={j} className={`h-3.5 w-9 ${j > 0 ? 'max-sm:hidden' : ''}`} />)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
