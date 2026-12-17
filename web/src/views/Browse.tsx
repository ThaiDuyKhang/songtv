import { useEffect, useMemo, useState } from 'react'
import { Loader2, Search, SlidersHorizontal, Tv2 } from 'lucide-react'
import type { CatalogIndex, Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { loadCountry } from '../lib/catalog'
import { ChannelCard } from '../components/ChannelCard'
import { Flag } from '../components/Flag'
import { setSettings, useStore } from '../lib/store'

const PAGE = 60

export function Browse({
  index,
  country,
  setCountry,
  category,
  setCategory,
  custom,
  onPlay,
}: {
  index: CatalogIndex | null
  country: string
  setCountry: (c: string) => void
  category: string
  setCategory: (c: string) => void
  custom: Channel[]
  onPlay: (ch: Channel) => void
}) {
  const { settings } = useStore()
  const [list, setList] = useState<Channel[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    if (country === 'CUS') {
      setList(custom)
      setLoading(false)
      setError('')
      return
    }
    let alive = true
    setLoading(true)
    setError('')
    loadCountry(country)
      .then((rows) => {
        if (alive) setList(rows)
      })
      .catch(() => {
        if (alive) setError('Không tải được danh sách kênh, thử lại sau.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [country, custom])

  useEffect(() => setLimit(PAGE), [country, category, q, settings.nsfw])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return list.filter((ch) => {
      if (!settings.nsfw && ch.x) return false
      if (category && !ch.g.includes(category) && ch.g[0] !== category) return false
      if (needle && !ch.n.toLowerCase().includes(needle)) return false
      return true
    })
  }, [list, category, q, settings.nsfw])

  const countryInfo = index?.countries.find((c) => c.code === country)
  const cats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const ch of list) {
      if (!settings.nsfw && ch.x) continue
      for (const g of ch.g) counts.set(g, (counts.get(g) || 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)
  }, [list, settings.nsfw])

  return (
    <div className="section-wrap pb-24 lg:pb-10">
      <div className="container-fluid">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="fs-display flex flex-wrap items-center gap-2.5 font-title font-extrabold text-chalk-100">
              {country !== 'CUS' && countryInfo && (
                <span className="inline-flex h-[1.15em] w-[1.7em] shrink-0 items-center justify-center overflow-hidden rounded-md ring-1 ring-white/15">
                  <Flag code={country} className="h-full w-full rounded-none object-cover" />
                </span>
              )}
              {country === 'CUS' ? 'Kênh của bạn' : countryInfo?.name || 'Kênh truyền hình'}
            </h1>
            <p className="fs-small mt-1 text-chalk-400">
              {loading ? 'Đang tải...' : `${filtered.length.toLocaleString('vi-VN')} kênh`}
              {category ? ` · ${catLabel(category)}` : ''}
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-chalk-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Lọc theo tên kênh..."
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-9 pr-3 text-sm text-chalk-100 outline-none transition placeholder:text-chalk-400 focus:border-gold-500/40"
              />
            </div>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2.5 text-sm text-chalk-100 outline-none focus:border-gold-500/40 sm:w-auto sm:max-w-[260px]"
            >
              {custom.length > 0 && <option value="CUS">Kênh của bạn ({custom.length})</option>}
              {(index?.countries || []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            onClick={() => setCategory('')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              !category ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200 hover:bg-white/10'
            }`}
          >
            Tất cả
          </button>
          {cats.map(([id, count]) => (
            <button
              key={id}
              onClick={() => setCategory(category === id ? '' : id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === id ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200 hover:bg-white/10'
              }`}
            >
              {catLabel(id)} <span className="opacity-60">{count}</span>
            </button>
          ))}
          <button
            onClick={() => setSettings({ nsfw: !settings.nsfw })}
            className={`ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              settings.nsfw ? 'bg-jade-500/20 text-jade-400' : 'bg-white/[0.06] text-chalk-400'
            }`}
            title="Hiện / ẩn kênh 18+"
          >
            <SlidersHorizontal size={13} /> 18+ {settings.nsfw ? 'Bật' : 'Tắt'}
          </button>
        </div>

        {error && <p className="panel px-4 py-3 text-sm text-red-400">{error}</p>}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-chalk-400">
            <Loader2 className="animate-spin" size={22} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="panel flex flex-col items-center gap-2 px-6 py-16 text-center">
            <Tv2 size={26} className="text-chalk-400" />
            <p className="text-sm text-chalk-200">Không có kênh nào khớp bộ lọc này.</p>
            <button onClick={() => { setQ(''); setCategory('') }} className="text-xs font-semibold text-gold-400">
              Xoá bộ lọc
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
              {filtered.slice(0, limit).map((ch) => (
                <ChannelCard key={ch.id} ch={ch} onPlay={onPlay} />
              ))}
            </div>
            {limit < filtered.length && (
              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => setLimit((l) => l + PAGE)}
                  className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-chalk-100 transition hover:border-gold-500/40 hover:bg-white/5"
                >
                  Xem thêm ({filtered.length - limit} kênh)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
