import { PageReady } from './page-ready'
import { MemberBadge3D } from '@/components/ui/member-badge-3d'
import { becomeMemberAction } from '@/lib/billing/actions'

/** Pop-up para o streamer cuja cortesia de membro acabou: aparece até ele o fechar ou avançar para a adesão. */
export function CourtesyEnded({ endedAt, preview = false }: { endedAt: string; preview?: boolean }) {
  return <PageReady param={[]} title="A tua oferta acabou" celebration="none" icon={<MemberBadge3D />}
    description="Obrigado por nos ajudares nesta fase inicial! Torna-te membro para continuares com as mesmas vantagens."
    action="Tornar-me membro"
    submit={{ action: becomeMemberAction, fields: {}, pendingLabel: 'A abrir…' }}
    dismissKey={preview ? undefined : `courtesy-ended:${endedAt}`} />
}
