import { useState } from 'react'

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/**
 * Cờ quốc gia dạng ảnh (không dùng emoji vì Windows/Chrome hiển thị thành 2 chữ cái).
 * Ảnh nằm sẵn trong /public/flags/<cc>.png nên không phụ thuộc CDN bên ngoài.
 */
export function Flag({
  code,
  className = 'h-3.5 w-5',
  title,
}: {
  code: string
  className?: string
  title?: string
}) {
  const [bad, setBad] = useState(false)
  const cc = (code || '').toLowerCase().trim()

  if (!cc || bad || cc.length !== 2) {
    return (
      <span
        title={title || code}
        className={`inline-flex shrink-0 items-center justify-center rounded-[3px] bg-white/10 font-mono text-[9px] uppercase leading-none tracking-tight text-chalk-300 ${className}`}
      >
        {code || '—'}
      </span>
    )
  }

  return (
    <img
      src={`${BASE}/flags/${cc}.png`}
      alt={code.toUpperCase()}
      title={title || code.toUpperCase()}
      loading="lazy"
      onError={() => setBad(true)}
      className={`inline-block shrink-0 rounded-[3px] object-cover ring-1 ring-white/15 ${className}`}
    />
  )
}
