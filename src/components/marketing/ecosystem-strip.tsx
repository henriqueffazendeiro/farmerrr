import { CircleCheck, Hand, CreditCard, Smartphone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TikTokIcon } from '@/components/ui/discord-icon'
import styles from './ecosystem.module.css'
import { PlatformSwap } from './platform-swap'

/** Integrações do farmerrr contadas numa frase grande, ao estilo do slideshow.sh. */
export function EcosystemStrip() {
  return (
    <section id="ecossistema" aria-label="Integrações" className="scroll-mt-20 px-5 pt-12 pb-20 sm:px-6 sm:py-32">
      <div className={cn(styles.statement, 'reveal mx-auto max-w-[60rem] text-center')}>
        <p className={styles.dimOut}>
          Ainda contas visualizações{' '}
          <span className={cn(styles.word, styles.red)}>
            <Hand strokeWidth={2.5} />à mão
          </span>
          ? Ou pior, cresces às escuras.
        </p>
        <p className={styles.dim}>
          Liga a tua{' '}
          <PlatformSwap /> stream e nós tratamos do resto.
        </p>
        <p className={styles.dim}>
          <span className={cn(styles.word, styles.blue)}>
            <TikTokIcon />
            Clips
          </span>{' '}
          contados{' '}
          {/* O ponto fica sempre colado à etiqueta. */}
          <span className="whitespace-nowrap">
            <span className={cn(styles.word, styles.green)}>
              <CircleCheck strokeWidth={2.5} />
              automaticamente
            </span>
            .
          </span>
        </p>
        <p className={styles.dim}>
          Prémios por{' '}
          <span className={cn(styles.word, styles.orange)}>
            <Smartphone strokeWidth={2.5} />
            MB WAY
          </span>{' '}
          ou cartão, processados pela{' '}
          <span className={cn(styles.word, styles.violet)}>
            <CreditCard strokeWidth={2.5} />
            Stripe
          </span>
          .
        </p>
      </div>
    </section>
  )
}
