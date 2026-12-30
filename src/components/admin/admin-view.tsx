import Image from 'next/image'
import type { ReactNode } from 'react'
import { AdminTabs } from './admin-tabs'
import { Avatar } from '@/components/ui/avatar'
import type { getAdminOverview } from '@/lib/admin/data'
import { compactNumber, fullNumber, money, plural } from '@/lib/format'
import { currentPeriodKey, periodLabel } from '@/lib/period'
import { FEES_START, feeFreePeriod } from '@/lib/prizes/fees'
import { streamLabels } from '@/lib/streams/model'

const dateFormat = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' })
const day = (value: string | null) => value ? dateFormat.format(new Date(value)) : 'nunca'

export function AdminView({ totals, pages, people, clippers, alerts }: Awaited<ReturnType<typeof getAdminOverview>>) {
  const period = currentPeriodKey({ period_mode: 'monthly', timezone: 'Europe/Lisbon' })
  const month = periodLabel(period)
  const free = feeFreePeriod(period)
  const feesMonth = periodLabel(FEES_START).toLowerCase()
  return (
    <div className="space-y-12">
      <section className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-end">
        <div>
          <h1 className="text-sm text-fg-muted">A receber em {month.toLowerCase()}</h1>
          <p className="nums mt-2 text-5xl font-semibold tracking-tight">{money(totals.feeEstimate)}</p>
          <p className="mt-3 text-sm text-fg-muted">
            {free ? `Mês sem taxas. A partir de ${feesMonth}, até ${money(totals.feeMax)} por mês com os prémios atuais.`
              : totals.feeMax > totals.feeEstimate ? `Até ${money(totals.feeMax)} se todos os lugares com prémio tiverem clipper.` : 'Estimativa pelo ranking de agora.'}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-6">
          <Figure label="Páginas" value={fullNumber(totals.pages)} hint={totals.withoutPrizes ? `${totals.withoutPrizes} sem prémios` : 'todas com prémios'} />
          <Figure label="Clippers" value={fullNumber(totals.clippers)} hint={`${fullNumber(totals.clips)} clips`} />
          <Figure label="Views" value={compactNumber(totals.views)} hint="desde o início" />
        </dl>
      </section>

      {alerts.length > 0 && (
        <section aria-label="A precisar de atenção" className="rounded-sm bg-gold/8 px-5 py-4">
          <ul className="space-y-1 text-sm text-gold">{alerts.map((alert, index) => <li key={index} className="break-words">{alert}</li>)}</ul>
        </section>
      )}

      <AdminTabs tabs={[
        { id: 'paginas', label: 'Páginas', count: pages.length, content: (
          <Table head={['Página', 'Canal', 'Prémios do mês', '#Clippers', '#Views do mês', '#A receber']}>
            {pages.map((page) => (
              <tr key={page.id}>
                <Cell sub={page.owner ?? 'Sem conta'}><a href={`/${page.slug}`} className="font-medium text-fg hover:text-accent">{page.name}</a></Cell>
                <Cell>
                  {page.channels.length === 0 ? <Muted>Nenhum</Muted> : page.channels.map((channel) => (
                    <a key={channel.id} href={channel.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-fg hover:text-accent">
                      <Image src={`/platforms/${channel.platform}.svg`} width={14} height={14} alt={streamLabels[channel.platform]} className="shrink-0 opacity-60 invert" />{channel.name}
                    </a>
                  ))}
                </Cell>
                {page.prizes.length === 0 ? <Cell><Muted>Sem prémios</Muted></Cell>
                  : <Cell sub={page.prizes.map((prize) => money(prize.cents)).join(' · ')}><span className="nums text-fg">{money(page.prizeTotal)}</span></Cell>}
                <Cell number>{fullNumber(page.clippers)}</Cell>
                <Cell number>{compactNumber(page.views)}</Cell>
                <Cell number sub={page.prizes.length === 0 ? undefined : page.member ? 'membro, sem taxa'
                  : free ? `até ${money(page.feeMax)} em ${feesMonth}`
                  : page.feeMax > page.feeEstimate ? `até ${money(page.feeMax)}` : undefined}>
                  {page.feeEstimate > 0 ? <span className="font-medium text-fg">{money(page.feeEstimate)}</span> : <Muted>{money(0)}</Muted>}
                </Cell>
              </tr>
            ))}
          </Table>
        ) },
        { id: 'clippers', label: 'Clippers', count: clippers.length, content: (
          <Table head={['Clipper', 'Página', '#Clips', '#Views', '#Atualizado']}>
            {clippers.map((clipper) => (
              <tr key={clipper.id}>
                <Cell>
                  <div className="flex items-center gap-3">
                    <Avatar src={clipper.avatarUrl} name={clipper.name} size="sm" />
                    {clipper.profileUrl
                      ? <a href={clipper.profileUrl} target="_blank" rel="noreferrer" className="font-medium text-fg hover:text-accent">{clipper.name}</a>
                      : <span className="font-medium text-fg">{clipper.name}</span>}
                  </div>
                </Cell>
                <Cell><PageLinks slugs={clipper.slugs} /></Cell>
                <Cell number>{fullNumber(clipper.clips)}</Cell>
                <Cell number><span className="text-fg">{compactNumber(clipper.views)}</span></Cell>
                <Cell number>{day(clipper.lastSyncedAt)}</Cell>
              </tr>
            ))}
          </Table>
        ) },
        { id: 'contas', label: 'Contas', count: people.length, content: (
          <Table head={['Email', 'Página', 'Plano', '#Último login', '#Criada']}>
            {people.map((person) => (
              <tr key={person.id}>
                <Cell><span className="font-medium text-fg">{person.email}</span></Cell>
                <Cell><PageLinks slugs={person.slugs} /></Cell>
                <Cell>{person.plan === 'Gratuito' ? <Muted>Gratuito</Muted> : <span className="text-accent">{person.plan}</span>}</Cell>
                <Cell number>{day(person.lastSignInAt)}</Cell>
                <Cell number>{day(person.createdAt)}</Cell>
              </tr>
            ))}
          </Table>
        ) },
      ]} />

      <section>
        <h2 className="text-sm font-medium">Desde o início</h2>
        <dl className="mt-4 grid grid-cols-2 gap-6 border-t border-line pt-5 sm:grid-cols-5">
          <Small label="Taxas recebidas" value={money(totals.fees)} />
          <Small label="Prémios pagos" value={money(totals.prizes)} hint={totals.waiting ? `${money(totals.waiting)} por levantar` : undefined} />
          <Small label="Membros pagos" value={fullNumber(totals.members)} hint={`mais ${totals.courtesy} de cortesia`} />
          <Small label="Contas" value={fullNumber(totals.accounts)} hint={`${totals.newAccounts} ${plural(totals.newAccounts, 'nova', 'novas')} em 30 dias`} />
          <Small label="Convites livres" value={fullNumber(totals.invitesOpen)} hint={`de ${totals.invites}`} />
        </dl>
      </section>
    </div>
  )
}

function Figure({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border-l border-line pl-5">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="nums mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
      <dd className="nums mt-1 text-xs text-fg-subtle">{hint}</dd>
    </div>
  )
}

function Small({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="nums mt-1 text-base font-medium">{value}</dd>
      {hint && <dd className="nums mt-0.5 text-xs text-fg-subtle">{hint}</dd>}
    </div>
  )
}

/** Cabeçalhos começados por "#" são colunas de números (à direita). */
function Table({ head, children }: { head: string[]; children: ReactNode[] }) {
  if (children.length === 0) return <p className="py-8 text-sm text-fg-muted">Ainda não há nada aqui.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="text-xs text-fg-subtle">
          <tr>{head.map((label) => <th key={label} scope="col" className={`py-4 pr-6 font-normal last:pr-0 ${label.startsWith('#') ? 'text-right' : ''}`}>{label.replace('#', '')}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line/60 border-t border-line/60">{children}</tbody>
      </table>
    </div>
  )
}

function Cell({ number, sub, children }: { number?: boolean; sub?: string; children: ReactNode }) {
  return (
    <td className={`py-3.5 pr-6 text-fg-muted last:pr-0 ${number ? 'nums text-right' : ''}`}>
      {children}
      {sub && <div className="nums mt-0.5 text-xs text-fg-subtle">{sub}</div>}
    </td>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-fg-subtle">{children}</span>

function PageLinks({ slugs }: { slugs: string[] }) {
  if (!slugs.length) return <Muted>Nenhuma</Muted>
  return <>{slugs.map((slug, index) => <span key={slug}>{index > 0 && ', '}<a href={`/${slug}`} className="hover:text-accent">{slug}</a></span>)}</>
}
