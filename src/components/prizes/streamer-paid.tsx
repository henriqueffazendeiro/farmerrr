import { money } from '@/lib/format'
import type { PaidPrizeMonth } from '@/lib/prizes/payments'
import { Laurel } from '@/components/leaderboard/laurel'
import { Avatar } from '@/components/ui/avatar'
import ranking from '@/components/leaderboard/ranking.module.css'

const dateLabel = (iso: string | null) => iso ? new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : null

const payoutStatus: Record<string, string> = {
  available: 'Por levantar',
  transferring: 'A caminho',
  paid: 'Levantado',
  canceled: 'Cancelado',
  awaiting_payment: 'À espera do pagamento',
}

/** Painel "Pagos" do streamer: cada mês de prémios já pago (no site) ou entregue (diretamente), com os vencedores. */
export function StreamerPaidView({ months }: { months: PaidPrizeMonth[] }) {
  if (!months.length) return <p className="text-sm text-fg-subtle">Ainda não pagaste prémios. Quando um mês acabar, os prémios entregues aparecem aqui.</p>
  const total = months.reduce((sum, month) => sum + month.prizesCents, 0)
  return <div className="space-y-8">
    <dl className="flex items-baseline justify-between border-b border-line/60 pb-4">
      <dt className="text-sm text-fg-muted">Total em prémios</dt>
      <dd className="nums text-2xl font-semibold">{money(total, months[0].currency)}</dd>
    </dl>
    {months.map(month => <section key={month.id}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="font-medium">{month.title.replace('Prémios de ', '')}</h3>
        <span className="nums font-medium">{money(month.prizesCents, month.currency)}</span>
      </div>
      <p className="mb-3 text-xs text-fg-subtle">
        {month.method === 'manual' ? 'Entregue diretamente aos vencedores' : 'Pago no site'}
        {dateLabel(month.paidAt) && ` · ${dateLabel(month.paidAt)}`}
        {month.feeCents > 0 && ` · taxa ${money(month.feeCents, month.currency)}`}
      </p>
      <ul className="divide-y divide-line/50 text-sm">
        {month.winners.map(winner => <li key={winner.position} className="flex items-center gap-3 py-2.5">
          {/* O lugar com a coroa de louros, como na tabela do ranking. */}
          <span className={`${ranking.position} ${winner.position <= 3 ? ranking[`rank${winner.position}`] : ''} !h-[30px] !w-[30px] shrink-0 [&>span]:!text-[11px] [&>svg]:!h-[26px] [&>svg]:!w-[30px]`} aria-label={`${winner.position}.º lugar`}>
            {winner.position <= 3 && <Laurel className={ranking.positionWreath} />}<span className={ranking.positionNumber}>{winner.position}</span>
          </span>
          <Avatar src={winner.avatarUrl} name={winner.name} size="sm" className="rounded-sm border-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{winner.name}</span>
            {month.method === 'stripe' && <span className="block truncate text-xs text-fg-subtle">{payoutStatus[winner.status] ?? winner.status}</span>}
          </span>
          <span className="nums shrink-0 font-medium">{money(winner.amountCents, month.currency)}</span>
        </li>)}
      </ul>
    </section>)}
  </div>
}
