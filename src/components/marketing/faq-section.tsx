'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Container } from '@/components/ui/container'

const QUESTIONS = [
  {
    question: 'O que é o farmerrr?',
    answer: 'Uma plataforma que transforma os clips da tua comunidade numa competição mensal. Recolhemos sozinhos as estatísticas dos clips e das tuas lives e mostramos tudo numa página pública: a classificação dos clippers, o alcance e o desempenho de cada stream.',
  },
  {
    question: 'Como começo uma competição?',
    answer: 'Crias conta, defines o nome da página e os prémios e partilhas o link. A classificação atualiza-se sozinha ao longo do mês. Demora 1 minuto.',
  },
  {
    question: 'Como é que os clippers participam?',
    answer: 'Abrem a tua página, carregam em “Participar” e ligam a conta onde publicam. A partir daí, os clips contam automaticamente.',
  },
  {
    question: 'Como funcionam os ratings?',
    answer: 'Cada live tem uma nota de 1 a 10: 65% vem dos votos da comunidade e 35% do desempenho dos clips face às tuas outras lives. Cada clip conta para a última live que já tinha acontecido quando foi publicado. Para o associar a outra, basta pôr o dia dela na descrição, por exemplo #20/11.',
  },
  {
    question: 'Como são entregues os prémios?',
    answer: 'Defines o prémio no início do mês (mínimo 100 €). No fim, pagas na plataforma (cartão, MB WAY ou Multibanco) e cada vencedor levanta o seu pelo Stripe, ou entregas diretamente e pagas só a taxa. O mês seguinte só avança depois de escolheres.',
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
                      <p className="pb-5 text-justify text-[15px] leading-relaxed text-fg-muted [hyphens:auto]" lang="pt">{answer}</p>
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
