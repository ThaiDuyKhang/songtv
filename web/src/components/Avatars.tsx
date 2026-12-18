import { useId } from 'react'
import { AVATARS } from '../lib/avatars'

/** Ảnh đại diện hoạt hình (vẽ SVG). */
export function Avatar({ id, size = 36, className = '' }: { id: string; size?: number; className?: string }) {
  const a = AVATARS.find((x) => x.id === id) || AVATARS[0]
  const clip = useId()
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={`shrink-0 rounded-full ${className}`} role="img" aria-label={a.name}>
      <defs>
        <clipPath id={clip}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="32" fill={a.bg} />
      <g clipPath={`url(#${clip})`}>{a.draw()}</g>
    </svg>
  )
}
