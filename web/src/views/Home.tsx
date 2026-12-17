import { Fragment, useMemo } from 'react'
import { ArrowRight, Flame, Globe2, Play, Radio, Sparkles } from 'lucide-react'
import type { CatalogIndex, Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { ChannelCard, ChannelLogo } from '../components/ChannelCard'
import { Flag } from '../components/Flag'
import { toggleFav, useStore, isFav } from '../lib/store'
import { BiliHome } from '../components/BiliHome'
import { HOME_SECTIONS, arrange, useLayout } from '../lib/layout'

export function Home({
  index,
  featured,
  vn,
  onPlay,
  onCountry,
  onCategory,
  onOpenBili,
}: {
  index: CatalogIndex | null
  featured: Channel[]
  /** Kênh Việt Nam — luôn hiện đầu trang */
  vn: Channel[]
  onPlay: (ch: Channel) => void
  onCountry: (code: string) => void
  onCategory: (id: string) => void
  onOpenBili: () => void
}) {
  useStore()
  useLayout()
  // Ưu tiên kênh Việt Nam: kênh chính của hero, hàng đầu tiên, và đứng trước trong "Kênh nổi bật"
  const vnTop = useMemo(() => [...vn].sort((a, b) => b.s.length - a.s.length), [vn])
  const hero = vnTop[0] || featured[0]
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
    hero: (
      <>
      <section className="section-wrap relative overflow-hidden bg-grid pb-0">
        <div className="container-fluid">
          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-gold-500/25 bg-gold-500/10 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.16em] text-gold-400">
                <Radio size={12} /> Truyền hình trực tuyến
              </span>
              <h1 className="fs-hero mt-4 font-title font-extrabold leading-[1.04] text-chalk-100">
                Mọi kênh.
                <br />
                <span className="gold-text">Một chỗ.</span> Không quảng cáo chen ngang.
              </h1>
              <p className="fs-body mt-4 max-w-[52ch] text-chalk-200/85">
                Hơn <b className="text-chalk-100">{index ? index.total_channels.toLocaleString('vi-VN') : '—'}</b> kênh trong nước và quốc tế — tin tức,
                thể thao, phim, thiếu nhi, âm nhạc. Bấm là phát, lưu kênh yêu thích, và dán playlist M3U/Xtream của riêng
                bạn vào là chạy.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => hero && onPlay(hero)}
                  className="inline-flex items-center gap-2 rounded-full bg-gold-500 px-5 py-3 text-sm font-bold text-ink-950 shadow-glow transition hover:bg-gold-400"
                >
                  <Play size={16} fill="currentColor" /> Xem ngay
                </button>
                <button
                  onClick={() => onCountry('VN')}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-chalk-100 transition hover:border-gold-500/40 hover:bg-white/5"
                >
                  <Flame size={16} className="text-jade-500" /> Kênh Việt Nam
                </button>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
                {[
                  { value: index ? index.total_channels.toLocaleString('vi-VN') : '—', label: 'Kênh' },
                  { value: index ? index.countries.length.toLocaleString('vi-VN') : '—', label: 'Quốc gia' },
                  { value: index ? index.total_streams.toLocaleString('vi-VN') : '—', label: 'Nguồn phát' },
                  { value: '0đ', label: 'Phí sử dụng' },
                ].map((s) => (
                  <div key={s.label} className="min-w-0">
                    <p className="fs-stat font-title font-extrabold text-chalk-100">{s.value}</p>
                    <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-chalk-400">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {hero && (
              <div className="relative mx-auto w-full min-w-0 max-w-[520px] lg:max-w-none">
                <div className="pointer-events-none absolute inset-0 rounded-[32px] bg-gold-500/10 blur-3xl" />
                <div className="panel relative overflow-hidden p-3 shadow-card">
                  <div className="aspect-video w-full overflow-hidden rounded-2xl bg-ink-800">
                    <ChannelLogo ch={hero} size="big" />
                  </div>
                  <div className="flex items-center gap-3 px-1 pt-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-chalk-100">{hero.n}</p>
                      <p className="truncate font-mono text-[10.5px] uppercase tracking-wider text-chalk-400">
                        {catLabel(hero.g[0]) || hero.c} · {hero.s.length} nguồn
                      </p>
                    </div>
                    <button
                      onClick={() => onPlay(hero)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-jade-500 text-ink-950 transition hover:bg-jade-400"
                      aria-label="Phát"
                    >
                      <Play size={18} fill="currentColor" />
                    </button>
                    <button
                      onClick={() => toggleFav(hero)}
                      className={`shrink-0 rounded-full border px-3 py-2 text-xs font-semibold transition ${
                        isFav(hero.id)
                          ? 'border-gold-500/40 bg-gold-500/10 text-gold-400'
                          : 'border-white/15 text-chalk-200 hover:border-white/30'
                      }`}
                    >
                      {isFav(hero.id) ? 'Đã lưu' : 'Lưu'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      </>
    ),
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
