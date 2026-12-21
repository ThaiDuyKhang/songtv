import { Fragment, useMemo } from 'react'
import { ArrowRight, Globe2, Sparkles } from 'lucide-react'
import type { CatalogIndex, Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { ChannelCard } from '../components/ChannelCard'
import { Flag } from '../components/Flag'
import { useStore } from '../lib/store'
import { BiliHome } from '../components/BiliHome'
import { HeroCarousel } from '../components/HeroCarousel'
import { PineDramaHome } from '../components/PineDramaHome'
import { useSite } from '../lib/site'
import { HOME_SECTIONS, arrange, useLayout } from '../lib/layout'

export function Home({
  index,
  featured,
  vn,
  onPlay,
  onCountry,
  onCategory,
  onOpenBili,
  onOpenPd,
}: {
  index: CatalogIndex | null
  featured: Channel[]
  /** Kênh Việt Nam — luôn hiện đầu trang */
  vn: Channel[]
  onPlay: (ch: Channel) => void
  onCountry: (code: string) => void
  onCategory: (id: string) => void
  onOpenBili: () => void
  onOpenPd?: () => void
}) {
  useStore()
  const site = useSite()
  useLayout()
  // Ưu tiên kênh Việt Nam: kênh chính của hero, hàng đầu tiên, và đứng trước trong "Kênh nổi bật"
  const vnTop = useMemo(() => [...vn].sort((a, b) => b.s.length - a.s.length), [vn])
  const featuredSorted = useMemo(
    () => [...featured].sort((a, b) => Number(b.c === 'VN') - Number(a.c === 'VN')),
    [featured],
  )
  const topCountries = useMemo(
    () => [...(index?.countries || [])].sort((a, b) => Number(b.code === 'VN') - Number(a.code === 'VN')).slice(0, 14),
    [index],
  )
  const cats = useMemo(() => (index?.categories || []).filter((c) => c.id !== 'xxx').slice(0, 10), [index])

  const sections: Record<string, React.ReactNode> = {
    hero: <HeroCarousel vn={vn} onPlay={onPlay} onOpenBili={onOpenBili} />,
    vn: (
      <>
      {vnTop.length > 0 && (
        <section className="section-wrap">
          <div className="container-fluid">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 fs-heading font-title font-bold text-chalk-100">
                  <Flag code="VN" className="h-[14px] w-[21px]" /> Kênh Việt Nam
                </h2>
                <p className="fs-small mt-1 text-chalk-400">{vnTop.length} kênh · VTV, HTV, truyền hình địa phương…</p>
              </div>
              <button
                onClick={() => onCountry('VN')}
                className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300"
              >
                Xem tất cả <ArrowRight size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {vnTop.slice(0, 18).map((ch) => (
                <ChannelCard key={ch.id} ch={ch} onPlay={onPlay} />
              ))}
            </div>
          </div>
        </section>
      )}
      </>
    ),
    pinedrama: site.pineDrama !== '0' ? <PineDramaHome onOpenAll={() => onOpenPd?.()} /> : null,
    bili: (
      <>
      <BiliHome onOpenBili={onOpenBili} />
      </>
    ),
    featured: (
      <>
      <section className="section-wrap pt-0">
        <div className="container-fluid">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h2 className="fs-heading font-title font-bold text-chalk-100">Kênh nổi bật</h2>
              <p className="fs-small mt-1 text-chalk-400">Nhiều nguồn phát nhất, chất lượng cao nhất</p>
            </div>
            <button
              onClick={() => onCountry('US')}
              className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300 sm:inline-flex"
            >
              Xem thêm <ArrowRight size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {featuredSorted.filter((ch) => ch.c !== 'VN').slice(0, 18).map((ch) => (
              <ChannelCard key={ch.id} ch={ch} onPlay={onPlay} />
            ))}
          </div>
        </div>
      </section>
      </>
    ),
    countries: (
      <>
      <section className="section-wrap pt-0">
        <div className="container-fluid">
          <div className="mb-4 flex items-center gap-2">
            <Globe2 size={16} className="text-jade-500" />
            <h2 className="fs-heading font-title font-bold text-chalk-100">Theo quốc gia</h2>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
            {topCountries.map((c) => (
              <button
                key={c.code}
                onClick={() => onCountry(c.code)}
                className="panel panel-hover flex items-center gap-2.5 px-2.5 py-2.5 text-left"
              >
                <span className="flex h-8 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white/[0.06] ring-1 ring-white/10">
                  <Flag code={c.code} className="h-full w-full rounded-none object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-chalk-100">{c.name}</span>
                  <span className="block font-mono text-[10px] text-chalk-400">{c.count} kênh</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
      </>
    ),
    categories: (
      <>
      <section className="section-wrap pt-0">
        <div className="container-fluid">
          <div className="mb-4 flex items-center gap-2">
            <Sparkles size={16} className="text-gold-500" />
            <h2 className="fs-heading font-title font-bold text-chalk-100">Thể loại</h2>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {cats.map((c) => (
              <button
                key={c.id}
                onClick={() => onCategory(c.id)}
                className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-br from-ink-700/80 to-ink-900 px-4 py-5 text-left transition hover:border-gold-500/30"
              >
                <p className="text-[13.5px] font-semibold text-chalk-100">{catLabel(c.id)}</p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-chalk-400">{c.count} kênh</p>
                <ArrowRight
                  size={16}
                  className="absolute right-3 top-4 text-chalk-400 transition group-hover:translate-x-1 group-hover:text-gold-400"
                />
              </button>
            ))}
          </div>
        </div>
      </section>
      </>
    ),
  }

  return (
    <div className="pb-24 lg:pb-10">
      {arrange('home', HOME_SECTIONS, (x) => x.id).map((x) => (
        <Fragment key={x.id}>{sections[x.id]}</Fragment>
      ))}
    </div>
  )
}
