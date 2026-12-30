import type { Metadata } from 'next'
import Link from 'next/link'
import { AdminView } from '@/components/admin/admin-view'
import { SignOutSettings } from '@/components/dashboard/account-settings'
import { BrandLogo } from '@/components/ui/brand-logo'
import { Container } from '@/components/ui/container'
import { requireAdmin } from '@/lib/admin/access'
import { getAdminOverview } from '@/lib/admin/data'

export const dynamic = 'force-dynamic'

// Corre antes da página: quem não tem acesso também não vê o título.
export async function generateMetadata(): Promise<Metadata> {
  await requireAdmin()
  return { title: 'Admin', robots: { index: false, follow: false } }
}

export default async function AdminPage() {
  await requireAdmin()
  const overview = await getAdminOverview()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line/50">
        <Container className="flex min-h-16 items-center justify-between gap-4 py-3">
          <Link href="/" aria-label="farmerrr — página inicial" className="inline-flex h-8 items-center"><BrandLogo /></Link>
          <div className="text-sm text-fg-muted"><SignOutSettings /></div>
        </Container>
      </header>
      <main className="min-w-0 flex-1 pt-10 pb-24 sm:pt-14">
        <Container><AdminView {...overview} /></Container>
      </main>
    </div>
  )
}
