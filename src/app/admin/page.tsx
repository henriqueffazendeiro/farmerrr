import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SignOutSettings } from '@/components/dashboard/account-settings'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { BrandLogo } from '@/components/ui/brand-logo'
import { Card } from '@/components/ui/card'
import { Container } from '@/components/ui/container'
import { Stat, StatGrid } from '@/components/ui/stat'
import { requireAdmin } from '@/lib/admin/access'
import { getAdminOverview } from '@/lib/admin/data'
import { compactNumber, fullNumber, money } from '@/lib/format'
import { streamLabels } from '@/lib/streams/model'

export const dynamic = 'force-dynamic'

// Corre antes da página: quem não tem acesso também não vê o título.
export async function generateMetadata(): Promise<Metadata> {
  await requireAdmin()
  return { title: 'Admin', robots: { index: false, follow: false } }
}

const dateFormat = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Lisbon' })
const timeFormat = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' })
const day = (value: string) => dateFormat.format(new Date(value))
const moment = (value: string | null) => value ? timeFormat.format(new Date(value)) : 'nunca'

export default async function AdminPage() {
  await requireAdmin()
  const { totals, pages, people, clippers, alerts } = await getAdminOverview()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line/50">
        <Container className="flex min-h-16 items-center justify-between gap-4 py-3">
          <Link href="/" aria-label="farmerrr — página inicial" className="inline-flex h-8 items-center"><BrandLogo /></Link>
          <div className="text-sm text-fg-muted"><SignOutSettings /></div>
        </Container>
      </header>
      <main className="min-w-0 flex-1 pt-8 pb-24 sm:pt-12">
        <Container className="space-y-12">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Admin</h1>
            <p className="mt-2 text-sm text-fg-muted">Os totais contam só dados reais. As páginas de demonstração ficam de fora.</p>
          </div>

          {alerts.length > 0 && (
            <Card className="border-gold/30 p-5">
              <h2 className="text-sm font-semibold text-gold">A precisar de atenção</h2>
              <ul className="mt-3 space-y-1.5 text-sm text-fg-muted">{alerts.map((alert, index) => <li key={index} className="break-words">{alert}</li>)}</ul>
            </Card>
          )}

          <Card className="space-y-8 p-5 sm:p-6">
            <StatGrid>
              <Stat label="Contas" value={fullNumber(totals.accounts)} hint={`${totals.newAccounts} nos últimos 30 dias`} />
              <Stat label="Páginas" value={fullNumber(totals.pages)} hint={`mais ${totals.demoPages} de demonstração`} />
              <Stat label="Clippers" value={fullNumber(totals.clippers)} hint="com TikTok ligado ao site" />
              <Stat label="Views" value={compactNumber(totals.views)} hint={`em ${fullNumber(totals.clips)} clips`} />
            </StatGrid>
            <StatGrid>
              <Stat label="Membros pagos" value={fullNumber(totals.members)} hint={`mais ${totals.courtesy} de cortesia`} />
              <Stat label="Prémios pagos" value={money(totals.prizes)} hint={`${money(totals.waiting)} por levantar`} />
              <Stat label="Taxas" value={money(totals.fees)} hint="cobradas sobre os prémios" />
              <Stat label="Convites livres" value={fullNumber(totals.invitesOpen)} hint={`de ${totals.invites} criados`} />
            </StatGrid>
          </Card>

          <Table title="Páginas" head={['Página', 'Conta', 'Canal', 'Clippers', 'Clips do mês', 'Views do mês', 'Criada']} empty="Ainda não há páginas.">
            {pages.map((page) => (
              <tr key={page.id}>
                <Cell>
                  <a href={`/${page.slug}`} className="font-medium text-fg hover:text-accent">{page.name}</a>
                  {page.demo && <Badge className="ml-2">Demonstração</Badge>}
                  <div className="text-xs text-fg-subtle">/{page.slug}</div>
                </Cell>
                <Cell>{page.owner ?? 'Sem conta'}</Cell>
                <Cell>
                  {page.channels.length === 0 ? 'Nenhum' : page.channels.map((channel) => (
                    <div key={channel.id}>
                      <a href={channel.url} target="_blank" rel="noreferrer" className="font-medium text-fg hover:text-accent">{channel.name}</a>
                      <div className="text-xs text-fg-subtle">{streamLabels[channel.platform]}</div>
                    </div>
                  ))}
                </Cell>
                <Cell number>{fullNumber(page.clippers)}</Cell>
                <Cell number>{fullNumber(page.clips)}</Cell>
                <Cell number>{fullNumber(page.views)}</Cell>
                <Cell>{day(page.createdAt)}</Cell>
              </tr>
            ))}
          </Table>

          <Table title="Contas" head={['Email', 'Plano', 'Página', 'Último login', 'Criada']} empty="Ainda não há contas.">
            {people.map((person) => (
              <tr key={person.id}>
                <Cell><span className="font-medium text-fg">{person.email}</span></Cell>
                <Cell><Badge tone={person.plan === 'Gratuito' ? 'neutral' : 'brand'}>{person.plan}</Badge></Cell>
                <Cell><PageLinks slugs={person.slugs} /></Cell>
                <Cell>{moment(person.lastSignInAt)}</Cell>
                <Cell>{day(person.createdAt)}</Cell>
              </tr>
            ))}
          </Table>

          <Table title="Clippers" head={['Clipper', 'Página', 'Clips', 'Views', 'Última sincronização', 'Entrou']} empty="Ainda nenhum clipper ligou o TikTok.">
            {clippers.map((clipper) => (
              <tr key={clipper.id}>
                <Cell>
                  <div className="flex items-center gap-3">
                    <Avatar src={clipper.avatarUrl} name={clipper.name} size="sm" />
                    <div>
                      {clipper.profileUrl
                        ? <a href={clipper.profileUrl} target="_blank" rel="noreferrer" className="font-medium text-fg hover:text-accent">{clipper.name}</a>
                        : <span className="font-medium text-fg">{clipper.name}</span>}
                      {clipper.username && <div className="text-xs text-fg-subtle">@{clipper.username}</div>}
                    </div>
                  </div>
                </Cell>
                <Cell><PageLinks slugs={clipper.slugs} /></Cell>
                <Cell number>{fullNumber(clipper.clips)}</Cell>
                <Cell number>{fullNumber(clipper.views)}</Cell>
                <Cell>{moment(clipper.lastSyncedAt)}</Cell>
                <Cell>{day(clipper.createdAt)}</Cell>
              </tr>
            ))}
          </Table>
        </Container>
      </main>
    </div>
  )
}

const NUMERIC = new Set(['Clippers', 'Clips', 'Views', 'Clips do mês', 'Views do mês'])

function Table({ title, head, empty, children }: { title: string; head: string[]; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h2 className="mb-4 text-lg font-semibold tracking-tight">{title} <span className="nums font-normal text-fg-subtle">{children.length}</span></h2>
      <Card className="overflow-x-auto">
        {children.length === 0 ? <p className="p-5 text-sm text-fg-muted">{empty}</p> : (
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="border-b border-line text-xs text-fg-subtle">
              <tr>{head.map((label) => <th key={label} scope="col" className={`px-5 py-3 font-medium ${NUMERIC.has(label) ? 'text-right' : ''}`}>{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">{children}</tbody>
          </table>
        )}
      </Card>
    </section>
  )
}

function Cell({ number, children }: { number?: boolean; children: ReactNode }) {
  return <td className={`px-5 py-3 text-fg-muted ${number ? 'nums text-right' : ''}`}>{children}</td>
}

function PageLinks({ slugs }: { slugs: string[] }) {
  if (!slugs.length) return <>Nenhuma</>
  return <>{slugs.map((slug, index) => <span key={slug}>{index > 0 && ', '}<a href={`/${slug}`} className="hover:text-accent">/{slug}</a></span>)}</>
}
