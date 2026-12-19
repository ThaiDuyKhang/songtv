import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus, Radio, TvMinimalPlay } from 'lucide-react'
import type { Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { hueFor, logoUrl } from '../lib/catalog'
import { isFav, toggleFav, useStore } from '../lib/store'
import { isBridgeConfigured } from '../lib/bili'
import { biliApi, cardTarget, type BiliCard, type BiliTarget } from '../lib/biliVideo'
import { BiliVideoPlayer } from './BiliVideoPlayer'
import { useSite } from '../lib/site'
import { getFollows } from '../lib/follows'

type Slide = { kind: 'tv'; ch: Channel } | { kind: 'bili'; card: BiliCard }


/** Kênh quốc gia lên banner trước (theo thứ tự), sau đó tới kênh nhiều nguồn nhất. */
const NATIONAL = [/^VTV ?1\b/i, /^HTV ?7\b/i, /^VTV ?3\b/i, /^HTV ?9\b/i, /^VTV ?6\b|^VTV ?Cần Thơ/i, /^VTV ?2\b/i, /^HTV ?2\b/i, /^THVL ?1\b|^Vĩnh Long ?1|^Vinh Long TV ?1/i, /^VTC ?1\b/i]

function pickChannels(vn: Channel[], n: number): Channel[] {
  const out: Channel[] = []
  for (const rx of NATIONAL) {
    const c = vn.find((x) => rx.test(x.n) && !out.includes(x))
    if (c) out.push(c)
    if (out.length >= n) return out
  }
  for (const c of [...vn].sort((a, b) => b.s.length - a.s.length)) {
    if (out.length >= n) break
    if (!out.includes(c) && c.l) out.push(c)
  }
  return out
}

/** Ảnh nền + hàng ảnh nhỏ của một slide. */
function Backdrop({ s, active, fit, zoom }: { s: Slide; active: boolean; fit: string; zoom: boolean }) {
  const [portrait, setPortrait] = useState(false)
  const [failed, setFailed] = useState(false)
  // ảnh dọc: phủ kín khung (mặc định) hoặc nền mờ + poster bên phải (Cài đặt → Hero trang chủ)
  const poster = portrait && fit === 'poster'
  if (s.kind === 'bili') {
    return (
      <div className={`absolute inset-0 transition-opacity duration-1000 ${active ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!active}>
        {/* ảnh dọc (poster phim): nền mờ phóng to + poster rõ bên phải */}
        <img
          src={s.card.cover}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={(e) => setPortrait(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth * 0.9)}
          className={`absolute inset-0 h-full w-full object-cover ${
            poster ? 'scale-125 blur-2xl brightness-[.55]' : `${portrait ? 'object-[50%_22%]' : ''} ${active && zoom ? 'hero-kenburns' : ''}`
          }`}
        />
        {poster && (
          <img
            src={s.card.cover}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute bottom-[14%] right-[6%] hidden aspect-[3/4] h-[68%] rounded-2xl object-cover shadow-[0_30px_80px_rgba(0,0,0,.7)] ring-1 ring-white/10 md:block"
          />
        )}
      </div>
    )
  }
  const hue = hueFor(s.ch.id)
  const logo = logoUrl(s.ch.l)
  const showLogo = !!logo && !failed
  return (
    <div
      className={`absolute inset-0 transition-opacity duration-1000 ${active ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden={!active}
      style={{
        background: `radial-gradient(90% 120% at 78% 40%, hsl(${hue} 60% 26%), hsl(${(hue + 40) % 360} 50% 10%) 55%, #05070e 85%)`,
      }}
    >
      <div className="absolute inset-0 bg-grid opacity-60" />
      {showLogo ? (
        <img
          src={logo}
          alt=""
          onError={() => setFailed(true)}
          className={`absolute right-[7%] top-1/2 hidden max-h-[46%] w-[34%] -translate-y-1/2 object-contain drop-shadow-[0_20px_50px_rgba(0,0,0,.6)] md:block ${active && zoom ? 'hero-float' : ''}`}
        />
      ) : (
        <span className="absolute right-[7%] top-1/2 hidden -translate-y-1/2 font-title text-[clamp(4rem,11vw,10rem)] font-black tracking-tighter text-white/15 md:block">
          {s.ch.n}
        </span>
      )}
    </div>
  )
}

function Thumb({ s }: { s: Slide }) {
  if (s.kind === 'bili') return <img src={s.card.cover} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
  const hue = hueFor(s.ch.id)
  const logo = logoUrl(s.ch.l)
  return (
    <div className="flex h-full w-full items-center justify-center p-2" style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 24%), #05070e)` }}>
      {logo ? <img src={logo} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-xs font-bold text-chalk-100">{s.ch.n}</span>}
    </div>
  )
}

/**
 * Hero trang chủ kiểu Netflix: ảnh nền tràn khung, tự chuyển 8 giây, xen kẽ kênh Việt Nam lớn và phim / anime mới từ Bilibili.
 * Di chuột vào thì dừng; vuốt trái / phải trên điện thoại; hàng ảnh nhỏ để chọn.
 */
export function HeroCarousel({ vn, onPlay, onOpenBili }: { vn: Channel[]; onPlay: (ch: Channel) => void; onOpenBili: () => void }) {
  useStore()
  const site = useSite()
  const mode = site.heroMode || 'both'
  const zoom = site.heroZoom !== '0'
  const DURATION = (parseInt(site.heroInterval, 10) || 8) * 1000
  const count = parseInt(site.heroCount, 10) || 10
  const [bili, setBili] = useState<BiliCard[]>([])
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [target, setTarget] = useState<BiliTarget | null>(null)
  const touchX = useRef<number | null>(null)

  // phim / anime mới cập nhật + phim lồng tiếng từ bilibili.tv
  useEffect(() => {
    if (!isBridgeConfigured() || mode === 'tv') return
    let alive = true
    Promise.allSettled([biliApi.row('timeline'), biliApi.row('kw:lồng tiếng')]).then((r) => {
      if (!alive) return
      const seen = new Set<string>()
      const take = (i: number, n: number) =>
        r[i].status === 'fulfilled'
          ? (r[i] as PromiseFulfilledResult<{ items: BiliCard[] }>).value.items.filter((c) => c.cover && !seen.has(c.id) && seen.add(c.id)).slice(0, n)
          : []
      const got = [...take(0, 10), ...take(1, 10)]
      if (got.length) return setBili(got)
      // quản trị chỉ cho kênh đang theo dõi → hero lấy video mới từ kênh theo dõi
      biliApi
        .feed(1, false, getFollows().map((f) => f.id))
        .then((f) => alive && setBili(f.items.filter((c) => c.cover).slice(0, 10)))
        .catch(() => undefined)
    })
    return () => {
      alive = false
    }
  }, [mode])

  const slides: Slide[] = useMemo(() => {
    const tv = mode === 'movies' ? [] : pickChannels(vn, mode === 'tv' ? count : Math.ceil(count / 2)).map((ch) => ({ kind: 'tv' as const, ch }))
    const bl = mode === 'tv' ? [] : bili.map((card) => ({ kind: 'bili' as const, card }))
    const out: Slide[] = []
    for (let i = 0; i < Math.max(tv.length, bl.length) && out.length < count; i++) {
      if (bl[i]) out.push(bl[i])
      if (tv[i] && out.length < count) out.push(tv[i])
    }
    // chỉ phim mà cầu nối lỗi → vẫn có kênh để banner không trống
    return out.length ? out : pickChannels(vn, count).map((ch) => ({ kind: 'tv' as const, ch }))
  }, [vn, bili, mode, count])

  const n = slides.length
  const cur = n ? idx % n : 0
  const go = (d: number) => n && setIdx((i) => (((i % n) + d) % n + n) % n)

  // tự chuyển; dừng khi di chuột vào, khi tab ẩn hoặc đang xem video
  useEffect(() => {
    if (n < 2 || paused || target) return
    const t = window.setTimeout(() => setIdx((i) => (i + 1) % n), DURATION)
    return () => window.clearTimeout(t)
  }, [cur, n, paused, target, DURATION])
  useEffect(() => {
    const v = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [])

  if (!n) return <section className="relative h-[clamp(420px,62vh,680px)] animate-pulse bg-ink-900/60" />
  const s = slides[cur]

  const title = s.kind === 'tv' ? s.ch.n : s.card.title
  const play = () => (s.kind === 'tv' ? onPlay(s.ch) : setTarget(cardTarget(s.card)))

  return (
    <section
      className="relative isolate h-[clamp(440px,66vh,720px)] overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current == null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
      }}
      aria-roledescription="carousel"
    >
      {slides.map((x, i) => (
        <Backdrop key={x.kind === 'tv' ? `tv:${x.ch.id}` : `bili:${x.card.id}`} s={x} active={i === cur} fit={site.heroFit} zoom={zoom} />
      ))}
      {/* lớp tối như Netflix: trái → phải và dưới → trên, hoà vào nền trang */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#05070e_0%,rgba(5,7,14,.88)_28%,rgba(5,7,14,.35)_58%,rgba(5,7,14,.1)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-[linear-gradient(0deg,#05070e_0%,rgba(5,7,14,.7)_40%,transparent_100%)]" />

      <div className="relative flex h-full flex-col justify-end px-[var(--section-px)] pb-[clamp(5.5rem,12vh,8.5rem)]">
        <div key={cur} className="hero-in max-w-[620px]">
          <div className="mb-3 flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em]">
            {s.kind === 'tv' ? (
              <>
                <span className="flex items-center gap-1.5 rounded bg-red-600 px-2 py-1 text-white">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Trực tiếp
                </span>
                <span className="text-chalk-300">{catLabel(s.ch.g[0]) || 'Truyền hình'} · Việt Nam</span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5 rounded bg-gold-500 px-2 py-1 text-ink-950">
                  <TvMinimalPlay size={12} /> {s.card.kind === 'ogv' ? 'Phim mới' : 'Bilibili'}
                </span>
                {(s.card.badge || s.card.duration) && <span className="text-chalk-300">{s.card.badge || s.card.duration}</span>}
              </>
            )}
          </div>
          <h1 className="line-clamp-2 font-title text-[clamp(2rem,5.2vw,4rem)] font-extrabold leading-[1.02] tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,.6)]">
            {title}
          </h1>
          <p className="mt-3 line-clamp-2 text-[clamp(0.9rem,1.3vw,1.05rem)] text-chalk-200/90">
            {s.kind === 'tv'
              ? `Xem trực tiếp ${s.ch.n} miễn phí, ${s.ch.s.length} nguồn phát dự phòng — tự chuyển nguồn khi lỗi.`
              : [s.card.author, s.card.views && (/xem/i.test(s.card.views) ? s.card.views : `${s.card.views} lượt xem`), 'phụ đề / lồng tiếng Việt']
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={play}
              className="flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-[15px] font-bold text-ink-950 shadow-lg transition hover:bg-white/85"
            >
              <Play size={18} fill="currentColor" /> {s.kind === 'tv' ? 'Xem ngay' : 'Phát'}
            </button>
            {s.kind === 'tv' ? (
              <button
                onClick={() => toggleFav(s.ch)}
                className="flex items-center gap-2 rounded-xl bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur transition hover:bg-white/25"
              >
                {isFav(s.ch.id) ? <Check size={18} /> : <Plus size={18} />} {isFav(s.ch.id) ? 'Đã lưu' : 'Danh sách'}
              </button>
            ) : (
              <button
                onClick={onOpenBili}
                className="flex items-center gap-2 rounded-xl bg-white/15 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur transition hover:bg-white/25"
              >
                <Info size={18} /> Xem thêm
              </button>
            )}
          </div>
        </div>
      </div>

      {/* điều khiển: mũi tên + hàng ảnh nhỏ có thanh chạy thời gian */}
      {n > 1 && (
        <>
          <div className="absolute bottom-5 right-[var(--section-px)] flex items-end gap-2">
            <button onClick={() => go(-1)} aria-label="Trước" className="hidden h-[40px] rounded-md bg-white/10 px-1.5 text-white/80 backdrop-blur transition hover:bg-white/20 hover:text-white sm:block">
              <ChevronLeft size={18} />
            </button>
            {slides.map((x, i) => (
              <button
                key={i}
                onClick={() => setIdx(i)}
                aria-label={x.kind === 'tv' ? x.ch.n : x.card.title}
                className={`relative overflow-hidden rounded-md transition-all ${
                  i === cur ? 'h-[52px] w-[92px] ring-2 ring-white' : 'h-[40px] w-[70px] opacity-60 hover:opacity-100'
                } hidden sm:block`}
              >
                <Thumb s={x} />
                {x.kind === 'tv' && <Radio size={11} className="absolute left-1 top-1 text-red-400" />}
                {i === cur && (
                  <span
                    key={`${cur}-${paused || !!target}`}
                    className="absolute bottom-0 left-0 h-[3px] bg-gold-500"
                    style={{ animation: paused || target ? 'none' : `hero-progress ${DURATION}ms linear forwards`, width: paused || target ? '100%' : undefined }}
                  />
                )}
              </button>
            ))}
            <button onClick={() => go(1)} aria-label="Sau" className="hidden h-[40px] rounded-md bg-white/10 px-1.5 text-white/80 backdrop-blur transition hover:bg-white/20 hover:text-white sm:block">
              <ChevronRight size={18} />
            </button>
            {/* điện thoại: chấm */}
            <div className="flex gap-1.5 sm:hidden">
              {slides.map((_, i) => (
                <button key={i} onClick={() => setIdx(i)} aria-label={`Slide ${i + 1}`} className={`h-1.5 rounded-full transition-all ${i === cur ? 'w-5 bg-white' : 'w-1.5 bg-white/40'}`} />
              ))}
            </div>
          </div>
        </>
      )}

      {target && (
        <BiliVideoPlayer key={`${target.kind}:${target.id}:${target.ep || ''}`} target={target} onClose={() => setTarget(null)} onLogin={onOpenBili} onChannel={onOpenBili} />
      )}
    </section>
  )
}
