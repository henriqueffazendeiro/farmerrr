'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Container } from '@/components/ui/container'

const QUESTIONS = [
  {
    question: 'O que é o farmerrr?',
    answer: 'É uma plataforma que transforma os clips da tua comunidade numa competição mensal. Ligamo-nos às principais plataformas de vídeo e de streaming para recolher automaticamente as estatísticas dos clips e das tuas lives, e reunimos tudo numa página pública: a classificação dos clippers, o alcance gerado e o desempenho de cada stream.',
  },
  {
    question: 'Como começo uma competição?',
    answer: 'Crias a tua conta, defines o nome da página, os prémios e as regras, e partilhas o link com a tua comunidade. A partir daí, a classificação atualiza-se sozinha ao longo do mês. A configuração demora apenas 1 minuto.',
  },
  {
    question: 'Como é que os clippers participam?',
    answer: 'Abrem a tua página, carregam em “Participar” e ligam a conta onde publicam os clips. A partir desse momento, os clips publicados contam automaticamente para a competição, sem formulários nem envios manuais.',
  },
  {
    question: 'Como funcionam os ratings?',
    answer: 'É uma espécie de IMDb das tuas streams: cada live tem uma nota de 1 a 10, que junta os votos da comunidade (65%) e o desempenho dos clips dessa live face às tuas outras lives (35%). Para um clip contar, basta pôr o dia da live na descrição, por exemplo #20/11.',
  },
  {
    question: 'Como são entregues os prémios?',
    answer: 'Defines o prémio no início do mês, com um mínimo de 100 €, e ele fica público. No fim do mês escolhes como o entregar. Podes pagá-lo na plataforma, por cartão, MB WAY ou Multibanco, e cada vencedor levanta o seu para a conta bancária, de forma segura através do Stripe, já com a taxa e os custos descontados. Ou podes entregá-lo diretamente aos vencedores, pagar só a taxa do farmerrr pelo Stripe e marcar os prémios como entregues. O mês seguinte só avança depois de escolheres uma das duas opções.',
  },
  {
    question: 'Qual é a taxa do farmerrr?',
    answer: 'Usar o farmerrr é gratuito. Só há uma taxa sobre os prémios em dinheiro, e a percentagem desce à medida que o prémio sobe: 12% em 100 €, 5,2% em 300 €, 4,8% em 500 €, 4,3% em 1000 €, 3,1% em 2000 € e 2,3% em 5000 €. Se pagares pela plataforma, a taxa e 2,10 € de processamento do Stripe por vencedor saem do prémio, por isso nunca pagas mais do que o valor do prémio. Na página da competição, cada lugar mostra quanto o clipper recebe, no mínimo. Se entregares os prémios diretamente, pagas só a taxa. Os membros (200 €/ano) não pagam a taxa do farmerrr: só se descontam os custos do Stripe.',
  },
]

/** `contained`: a linha de cima fica dentro da largura máxima do conteúdo (em vez de atravessar o ecrã). */
export function FaqSection({ contained = false }: { contained?: boolean } = {}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <section id="faq" aria-labelledby="faq-title" className={contained ? 'scroll-mt-24 pb-20 sm:pb-28' : 'scroll-mt-24 py-20 sm:py-28'}>
      <Container className="reveal">
        <div className={contained ? 'border-t border-line/50 pt-20 sm:pt-28' : undefined}>
          {/* Mesmo tamanho do título "Torna-te membro." */}
          <h2 id="faq-title" className="mx-auto mb-14 max-w-[46rem] text-center text-4xl leading-[1.05] font-medium tracking-[-0.04em] text-balance sm:mb-20 sm:text-5xl">
            Perguntas
          </h2>

          <div className="mx-auto max-w-[46rem] border-b border-white/10">
            {QUESTIONS.map(({ question, answer }, index) => {
              const isOpen = openIndex === index
              return (
                <div key={question} className="border-t border-white/10">
                  <h3>
                    <button type="button" id={`faq-question-${index}`} aria-expanded={isOpen} aria-controls={`faq-answer-${index}`} onClick={() => setOpenIndex(isOpen ? null : index)} className="flex w-full cursor-pointer items-center justify-between gap-6 rounded-sm py-4 text-left text-[17px] tracking-[-0.015em] text-fg transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                      {question}
                      <Plus aria-hidden="true" className={`size-5 shrink-0 transition-[rotate,color] duration-300 ease-in-out motion-reduce:transition-none ${isOpen ? 'rotate-45 text-accent' : 'rotate-0 text-fg-subtle'}`} />
                    </button>
                  </h3>
                  <div id={`faq-answer-${index}`} role="region" aria-labelledby={`faq-question-${index}`} aria-hidden={!isOpen} inert={!isOpen} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="min-h-0 overflow-hidden">
                      <p className="pb-5 text-[15px] leading-relaxed text-fg-muted">{answer}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </Container>
    </section>
  )
}
