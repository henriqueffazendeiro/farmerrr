import type { Metadata } from 'next'
import { PricingCards } from '@/components/marketing/pricing-cards'
import { Container } from '@/components/ui/container'

export const metadata: Metadata = {
  title: 'Preços',
}

export default function PricingPage() {
  return (
    <section className="py-20 sm:py-28">
      <Container>
        <div className="text-center">
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
            Torna-te membro.
            <br />
            <span className="text-fg-subtle">Zero taxas.</span>
          </h1>
        </div>

        <PricingCards />
      </Container>
    </section>
  )
}
