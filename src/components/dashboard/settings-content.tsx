import { Fragment } from 'react'
import { notFound, redirect } from 'next/navigation'
import { LeaderboardForm } from '@/components/dashboard/leaderboard-form'
import { StreamConnections } from '@/components/dashboard/stream-connections'
import { AccountSettings } from '@/components/dashboard/account-settings'
import { ProfileImageDraft } from '@/components/dashboard/profile-image-draft'
import { getMyCreator, getOwnedLeaderboard, getRewards } from '@/lib/db/queries'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Creator, Leaderboard } from '@/lib/db/types'
import {
  updateLeaderboardAction,
} from '@/lib/leaderboards/actions'
import { Button } from '@/components/ui/button'
import { signOutAction } from '@/lib/auth/actions'
import { openBillingPortal } from '@/lib/billing/actions'
import { isMember } from '@/lib/billing/stripe'
import { ButtonLink } from '@/components/ui/button'
import { streamerPrizeNotices } from '@/components/prizes/streamer-prizes'

/** Página de demonstração (sem dono): a competição e o creator lidos diretamente, sem conta. */
async function demoBoard(id: string) {
  const db = createAdminClient()
  const { data: leaderboard } = await db.from('leaderboards').select('*').eq('id', id).single<Leaderboard>()
  const { data: creator } = leaderboard ? await db.from('creators').select('*').eq('id', leaderboard.creator_id).single<Creator>() : { data: null }
  return [leaderboard, creator] as const
}

/**
 * `demo`: as mesmas definições, para a página de demonstração (as ações são travadas no browser pelo DemoSandbox).
 * `signOut`: false na página do streamer, onde sair é o ícone da porta no cabeçalho.
 */
export async function SettingsContent({ id, streams, premios, demo = false, signOut = true }: { id: string; streams?: string; premios?: string; demo?: boolean; signOut?: boolean }) {
  const [leaderboard, creator] = demo ? await demoBoard(id) : await Promise.all([getOwnedLeaderboard(id), getMyCreator()])
  if (!leaderboard) notFound()
  if (!creator) redirect('/dashboard/inicio')

  const [rewards, member, account] = await Promise.all([
    getRewards(id),
    demo || !creator.owner_id ? false : isMember(creator.owner_id),
    StreamConnections({ creatorId: creator.id, notice: streams }).then(children => AccountSettings({ children, demo: demo ? creator : undefined })),
  ])

  // Esta função é chamada diretamente pela página (não como <SettingsContent />), por isso o React
  // vê estes filhos como uma lista: cada um precisa de key.
  return (
    <ProfileImageDraft>
      <Fragment key="account">{account}</Fragment>
      <LeaderboardForm
        key="form"
        mode="edit"
        action={updateLeaderboardAction}
        creatorName={creator.name}
        defaultSlug={creator.handle}
        leaderboard={leaderboard}
        rewards={rewards}
      />

      {/* Sem a lista de prémios pagos: só fica o aviso de quando o pagamento falha (pagar faz-se no aviso da página pública). */}
      {premios && streamerPrizeNotices[premios] && <p key="prizes" role="status" className="mt-6 text-sm">{streamerPrizeNotices[premios]}</p>}

      {/* ─── Conta ─────────────────────────────────────────────────────── */}
      <section key="conta" aria-labelledby="conta-title" className="mt-6 pt-6">
        <h3 id="conta-title" className="mb-1.5 text-xs text-fg-muted">Conta</h3>
        <div className={`grid gap-2 ${signOut ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {/* Membros: portal do Stripe. Os restantes: tornar-se membro (plano anual, sem a taxa do farmerrr). */}
          {member ? <form action={openBillingPortal}><Button type="submit" variant="secondary" className="w-full border-0">Gerir subscrição</Button></form>
            : <ButtonLink href="/dashboard/subscricao" variant="secondary" className="w-full border-0">Tornar-me membro</ButtonLink>}
          {signOut && <form action={signOutAction}><Button type="submit" variant="danger" className="w-full border-0 bg-danger/10 hover:bg-danger/20">Terminar sessão</Button></form>}
        </div>
      </section>
    </ProfileImageDraft>
  )
}
