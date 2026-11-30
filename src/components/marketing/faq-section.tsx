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
    answer: 'No fim de cada mês, pagas os prémios diretamente na plataforma, por cartão ou Multibanco, e cada vencedor levanta o seu para a conta bancária, de forma segura através do Stripe. Se preferires, podes combinar a entrega diretamente com os vencedores e marcar os prémios como entregues.',
  },
  {
    question: 'Quanto custa?',
    answer: 'O plano mensal custa 25 € e o anual 200 €, o que representa uma poupança de 100 € por ano. Começas com 14 dias grátis e não há fidelização: podes cancelar quando quiseres.',
  },
]

/** `contained`: a linha de cima fica dentro da largura máxima do conteúdo (em vez de atravessar o ecrã). */
export function FaqSection({ contained = false }: { contained?: boolean } = {}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  return (
    <section id="faq" aria-labelledby="faq-title" className={contained ? 'scroll-mt-24 pb-20 sm:pb-28' : 'scroll-mt-24 border-t border-line/50 py-20 sm:py-28'}>
      <Container>
        <div className={contained ? 'flex w-full flex-col gap-10 border-t border-line/50 pt-20 sm:pt-28' : 'flex w-full flex-col gap-10'}>
          <div>
            <h2 id="faq-title" className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">Perguntas frequentes<span className="text-accent">.</span></h2>
          </div>

          <div className="border-t border-line">
            {QUESTIONS.map(({ question, answer }, index) => {
              const isOpen = openIndex === index
              return (
                <div key={question} className="border-b border-line">
                  <h3>
                    <button type="button" id={`faq-question-${index}`} aria-expanded={isOpen} aria-controls={`faq-answer-${index}`} onClick={() => setOpenIndex(isOpen ? null : index)} className="flex w-full cursor-pointer items-center justify-between gap-6 rounded-sm py-6 text-left text-sm font-medium text-fg transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:text-base">
                      {question}
                      <Plus aria-hidden="true" size={18} className={`shrink-0 transition-[rotate,color] duration-300 ease-in-out motion-reduce:transition-none ${isOpen ? 'rotate-45 text-accent' : 'rotate-0 text-fg-subtle'}`} />
                    </button>
                  </h3>
                  <div id={`faq-answer-${index}`} role="region" aria-labelledby={`faq-question-${index}`} aria-hidden={!isOpen} inert={!isOpen} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="min-h-0 overflow-hidden">
                      <p className="pb-6 text-justify text-sm leading-7 text-fg-muted sm:text-left">{answer}</p>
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
