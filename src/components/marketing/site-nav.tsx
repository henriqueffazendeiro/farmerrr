import Link from 'next/link'
import { BrandLogo } from '@/components/ui/brand-logo'
import { AuthNavButton } from './auth-nav-button'
import { Container } from '@/components/ui/container'

export const SOCIAL_LINKS = [
  { href: 'https://x.com/f_azendeiro', label: 'Twitter' },
  { href: 'https://discord.gg/ee9r5ddFys', label: 'Discord' },
] as const

export function SiteNav() {
  return (
    <header className="sticky top-0 z-50 border-b border-line/50 bg-canvas/70 backdrop-blur-xl">
      <Container className="flex h-14 items-center justify-between sm:h-16">
        <Link href="/">
          <BrandLogo />
        </Link>

        {/* No telemóvel só aparece o Login (à direita); o Discord só a partir de 640px. O Twitter fica só no footer. */}
        <nav className="flex items-center gap-2">
          {SOCIAL_LINKS.filter((link) => link.label !== 'Twitter').map((link) => (
            <Link
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-sm px-3 py-2 text-sm text-fg-muted transition-colors hover:text-fg sm:block"
            >
              {link.label}
            </Link>
          ))}
          <AuthNavButton />
        </nav>
      </Container>
    </header>
  )
}
