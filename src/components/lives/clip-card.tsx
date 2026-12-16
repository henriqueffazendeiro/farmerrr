import Image from 'next/image'
import { TikTokPlay } from '@/components/leaderboard/tiktok-stat-icons'
import { compactNumber } from '@/lib/format'
import { formatCount } from './scale'
import type { LiveClip } from './live-clips'
import { ClipSocialIcon } from './clip-social-icon'
import styles from './live-clips.module.css'

/**
 * Cartão vertical de um clip (o do "Absolute Cinema"): miniatura 9:16, o autor em cima à esquerda (e o #1 à direita), métricas à direita e as views em baixo à esquerda.
 * Sem `onPlay` é só para ver (a faixa da página inicial).
 * Tem de estar dentro de um elemento com `styles.panel` (de live-clips.module.css).
 */
export function ClipCard({ clip, top = false, onPlay }: { clip: LiveClip; top?: boolean; onPlay?: () => void }) {
  return <article className={styles.card} data-clip-id={clip.id} data-views={clip.views}>
    <div className={styles.thumbnail}>
      {clip.thumbnail && <Image src={clip.thumbnail} alt={clip.title} fill unoptimized sizes="(max-width: 520px) 90vw, (max-width: 980px) 45vw, 250px" />}
      <div className={styles.shade} />
      <div className={styles.badges}>
        <span className={styles.author} title={`@${clip.author}`}>
          {clip.avatar && <Image src={clip.avatar} alt="" width={24} height={24} unoptimized />}
          <strong>{clip.authorName}</strong>
        </span>
        {top && <span className={styles.topBadge}>#1</span>}
      </div>
      {onPlay && <button type="button" className={styles.playOverlay} onClick={onPlay} aria-label={`Assistir: ${clip.title}`} aria-haspopup="dialog" />}
      <div className={styles.metrics}>
        {([
          { label: 'gostos', value: clip.likes, icon: 'like' },
          { label: 'comentários', value: clip.comments, icon: 'comment' },
          { label: 'favoritos', value: clip.favorites, icon: 'favorite' },
          { label: 'partilhas', value: clip.shares, icon: 'share' },
        ] as const).map(metric => <span key={metric.label} aria-label={metric.value == null ? `${metric.label}: contagem indisponível` : `${formatCount(metric.value)} ${metric.label}`} title={metric.value == null ? 'Contagem indisponível' : metric.label}>
          <ClipSocialIcon name={metric.icon} />
          <span>{metric.value == null ? '—' : compactNumber(metric.value)}</span>
        </span>)}
      </div>
      <span className={styles.views} aria-label={`${formatCount(clip.views)} visualizações`}><TikTokPlay size={14} />{compactNumber(clip.views)}</span>
    </div>
  </article>
}
