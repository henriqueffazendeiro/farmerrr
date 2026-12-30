import type { ReactNode } from 'react'
import { money } from '@/lib/format'
import { feePercent, manualFeePercent, percentLabel } from '@/lib/prizes/fees'

/** Prémios totais usados nos exemplos da tabela. */
const EXAMPLES = [10_000, 30_000, 50_000, 100_000]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-6 first:mt-0">
    <h3 className="mb-1.5 font-semibold">{title}</h3>
    <div className="space-y-1.5 text-sm text-fg-muted">{children}</div>
  </section>
}

/**
 * "Como funciona" da página Prémios: o automático, o manual e a taxa de cada um, com e sem adesão de membro.
 * As percentagens vêm das mesmas regras que o pagamento usa (lib/prizes/fees).
 */
export function PrizeHowItWorks({ free = false }: { /** Mês sem a taxa do farmerrr. */ free?: boolean }) {
  return <div>
    <Section title="Automático">
      <p>O streamer paga os prémios no site e cada vencedor levanta o seu para o IBAN.</p>
      <p>A taxa é descontada do prémio de cada vencedor.</p>
    </Section>

    <Section title="Manual">
      <p>O streamer paga diretamente a cada vencedor e marca os prémios como entregues.</p>
      <p>Os vencedores recebem o prémio inteiro. A taxa é paga pelo streamer.</p>
      <p>Se fores membro, não há taxa: basta marcar os prémios como entregues e a competição passa logo para o mês seguinte.</p>
    </Section>

    <Section title="Taxa">
      {free && <p className="text-fg">Este mês não há taxa do farmerrr para ninguém. No automático descontam-se só os custos do Stripe, como para os membros.</p>}
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-fg-subtle">
          <tr className="border-b border-line/60">
            <th className="py-2 pr-2 font-medium">Prémio total</th>
            <th className="py-2 pr-2 font-medium">Automático</th>
            <th className="py-2 pr-2 font-medium">Automático (membro)</th>
            <th className="py-2 pr-2 font-medium">Manual</th>
            <th className="py-2 font-medium">Manual (membro)</th>
          </tr>
        </thead>
        <tbody className="nums divide-y divide-line/50 text-fg">
          {EXAMPLES.map(pool => <tr key={pool}>
            <td className="py-2 pr-2">{money(pool)}</td>
            <td className="py-2 pr-2">{percentLabel(feePercent(pool))}</td>
            <td className="py-2 pr-2">{percentLabel(feePercent(pool, { member: true }))}</td>
            <td className="py-2 pr-2">{percentLabel(manualFeePercent(pool))}</td>
            <td className="py-2">{percentLabel(0)}</td>
          </tr>)}
        </tbody>
      </table>
    </Section>
  </div>
}
