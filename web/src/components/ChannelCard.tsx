import { useEffect, useMemo, useState } from 'react'
import { Check, Heart, Play } from 'lucide-react'
import type { Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { hueFor, initials, logoUrl } from '../lib/catalog'
import { isFav, toggleFav, useStore } from '../lib/store'
import { Flag } from './Flag'

function useImgState(src: string) {
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>(src ? 'loading' : 'fail')
  useEffect(() => {
    setState(src ? 'loading' : 'fail')
  }, [src])
  return [state, setState] as const
}

export function ChannelLogo({ ch, size = 'card' }: { ch: Channel; size?: 'card' | 'big' }) {
  const src = logoUrl(ch.l)
  const [state, setState] = useImgState(src)
  const hue = hueFor(ch.id)
  const showImg = !!src && state !== 'fail'

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl"
      style={{
        background: `radial-gradient(120% 120% at 50% 0%, hsl(${hue} 55% 20% / 0.95), hsl(${(hue + 30) % 360} 45% 9%) 70%, #05070e)`,
      }}
    >
      {/* lớp lưới mờ tạo cảm giác "khung phát sóng" */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.28) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />

      {showImg ? (
        <>
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-500"
            style={{
              background: `radial-gradient(60% 60% at 50% 45%, hsl(${hue} 70% 45% / 0.22), transparent 70%)`,
              opacity: state === 'ok' ? 1 : 0,
            }}
          />
          {state === 'loading' && <div className="absolute inset-0 animate-pulse bg-white/[0.05]" />}
          <img
            src={src}
            alt={ch.n}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setState('ok')}
            onError={() => setState('fail')}
            className={`relative max-h-[74%] max-w-[80%] object-contain drop-shadow-[0_8px_22px_rgba(0,0,0,0.65)] transition-all duration-500 group-hover:scale-[1.06] ${
              state === 'ok' ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </>
      ) : (
        <div className="relative flex flex-col items-center justify-center gap-1.5 px-3 text-center">
          <span
            className={`flex items-center justify-center rounded-2xl border border-white/20 bg-white/[0.09] px-2.5 py-1.5 font-title font-black leading-none tracking-[-0.02em] text-white/95 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.9)] backdrop-blur-sm ${
              size === 'big' ? 'text-3xl' : 'text-[15px]'
            }`}
          >
            {initials(ch.n)}
          </span>
        </div>
      )}

      {/* cờ quốc gia ở góc — luôn hiển thị để biết kênh thuộc nước nào */}
      {ch.c && ch.c !== 'CUS' && (
        <span className="absolute left-1.5 top-1.5 overflow-hidden rounded-[3px] shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
          <Flag code={ch.c} className={size === 'big' ? 'h-[13px] w-[19px]' : 'h-[10px] w-[15px]'} />
        </span>
      )}
    </div>
  )
}

export function ChannelCard({
  ch,
  onPlay,
  active,
}: {
  ch: Channel
  onPlay: (ch: Channel) => void
  active?: boolean
}) {
  useStore()
  const fav = isFav(ch.id)
  const group = ch.g[0] || ''
  const multi = useMemo(() => ch.s.length > 1, [ch.s.length])

  return (
    <div
      className={`group relative min-w-0 cursor-pointer rounded-2xl border p-2 transition-all duration-300 lift ${
        active
          ? 'border-gold-500/60 bg-gold-500/[0.07]'
          : 'border-white/[0.07] bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.06]'
      }`}
      onClick={() => onPlay(ch)}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-ink-800">
        <div className="absolute inset-0">
          <ChannelLogo ch={ch} />
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-ink-950/55 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-500 text-ink-950 shadow-glow">
            <Play size={18} fill="currentColor" />
          </span>
        </div>
        {ch.o === 1 && (
          <span className="absolute bottom-1.5 right-1.5 rounded-md bg-ink-950/80 px-1.5 py-0.5 font-mono text-[10px] text-chalk-300">
            24/7*
          </span>
        )}
        {multi && (
          <span className="absolute right-1.5 top-1.5 rounded-md bg-jade-500/20 px-1.5 py-0.5 font-mono text-[10px] text-jade-300 ring-1 ring-jade-500/30 backdrop-blur-sm">
            {ch.s.length} nguồn
          </span>
        )}
      </div>

      <div className="mt-2 flex items-start gap-2 px-1 pb-1">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold leading-snug text-chalk-100" title={ch.n}>
            {ch.n}
          </p>
          <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10.5px] uppercase tracking-wide text-chalk-400">
            {ch.c && ch.c !== 'CUS' && <Flag code={ch.c} className="h-[9px] w-[13px]" />}
            <span className="truncate">{ch.c === 'CUS' ? 'Của bạn' : catLabel(group) || ch.c}</span>
          </p>
        </div>
        <button
          aria-label="Yêu thích"
          onClick={(e) => {
            e.stopPropagation()
            toggleFav(ch)
          }}
          className={`mt-0.5 shrink-0 rounded-lg p-1 opacity-0 transition group-hover:opacity-100 focus:opacity-100 ${
            fav ? 'text-gold-500 opacity-100' : 'text-chalk-400 hover:text-chalk-100'
          }`}
        >
          {fav ? <Check size={15} /> : <Heart size={15} />}
        </button>
      </div>
    </div>
  )
}
