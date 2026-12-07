import Link from 'next/link'
import { Container } from '@/components/ui/container'
import { SOCIAL_LINKS } from './site-nav'

type FooterLink = { href: string; label: string; external?: boolean }

// Cada link aponta para um sítio diferente que existe mesmo. As secções da
// página inicial (#como-funciona, #ecossistema, #precos, #faq) estão em (marketing)/page.tsx.
const FOOTER_GROUPS: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Produto',
    links: [
      { href: '/#como-funciona', label: 'Como funciona' },
      { href: '/#ecossistema', label: 'Integrações' },
      { href: '/precos', label: 'Preços' },
      { href: '/entrar?seguinte=/dashboard/novo', label: 'Criar competição' },
    ],
  },
  {
    title: 'Comunidade',
    links: SOCIAL_LINKS.map((link) => ({ ...link, external: true })),
  },
  {
    title: 'Recursos',
    links: [
      { href: '/#faq', label: 'Perguntas frequentes' },
      { href: 'mailto:farmerrr.support@gmail.com', label: 'Contacto' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/termos', label: 'Termos de Serviço' },
      { href: '/legal/privacidade', label: 'Política de Privacidade' },
    ],
  },
]

// Pequena cruz onde o separador encontra as linhas laterais (igual às de lines.module.css).
const CROSS = 'pointer-events-none absolute -top-[5px] z-20 size-[9px] max-sm:hidden'
const CROSS_LINE = 'rgb(241 240 236 / 0.35)'
const CROSS_STYLE = {
  background: `linear-gradient(${CROSS_LINE}, ${CROSS_LINE}) center / 100% 1px no-repeat, linear-gradient(${CROSS_LINE}, ${CROSS_LINE}) center / 1px 100% no-repeat`,
}

const SIDE_FADE = { background: 'linear-gradient(to bottom, rgb(255 255 255 / 0.1) calc(100% - 26rem), transparent calc(100% - 4rem))' }

export function SiteFooter() {
  return (
    // Continua a moldura do corpo: mesma largura, linhas laterais e o mesmo separador (com as cruzes) em cima.
    <footer className="relative mx-auto mt-24 w-full overflow-clip border-t border-white/10 bg-canvas pt-16 [overflow-clip-margin:5px] sm:w-[min(1100px,calc(100%-3rem))] sm:pt-20">
      {/* Linhas laterais que se desvanecem no fim (o inverso do início das linhas do corpo). */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-px max-sm:hidden" style={SIDE_FADE} />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-px max-sm:hidden" style={SIDE_FADE} />
      <span aria-hidden="true" className={`${CROSS} -left-[5px]`} style={CROSS_STYLE} />
      <span aria-hidden="true" className={`${CROSS} -right-[5px]`} style={CROSS_STYLE} />
      <Container className="relative z-10">
        {/* O conjunto das colunas fica centrado; o texto de cada coluna continua alinhado à esquerda. */}
        <div className="grid gap-y-10 py-12 sm:grid-cols-[repeat(2,auto)] sm:justify-center sm:gap-x-16 lg:grid-cols-[repeat(4,auto)] lg:gap-x-24">
          {FOOTER_GROUPS.map((group) => (
            <div key={group.title}>
              <h2 className="text-lg font-semibold text-fg sm:text-xl">{group.title}</h2>
              <ul className="mt-4 space-y-3">
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.label}`}>
                    <Link
                      href={link.href}
                      target={link.external ? '_blank' : undefined}
                      rel={link.external ? 'noreferrer' : undefined}
                      className="text-sm text-fg-muted transition-colors hover:text-accent"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="py-6">
          <p className="text-center text-sm text-fg-subtle">
            © {new Date().getFullYear()} farmerrr. Todos os direitos reservados.
          </p>
        </div>
      </Container>

      <div
        aria-hidden
        className="pointer-events-none mt-2 flex justify-center overflow-hidden px-5 pb-4 select-none sm:px-8"
      >
        <svg
          viewBox="0 0 1000 190"
          className="w-full max-w-[1100px]"
          role="presentation"
          style={{ overflow: 'visible' }}
        >
          <text
            x="0"
            y="160"
            textLength="1000"
            lengthAdjust="spacing"
            fontSize={200}
            fontWeight={600}
            fill="color-mix(in oklab, var(--color-fg) 3.5%, var(--color-canvas))"
            style={{ fontFamily: 'inherit' }}
          >
            farmerrr
          </text>
        </svg>
      </div>
    </footer>
  )
}
