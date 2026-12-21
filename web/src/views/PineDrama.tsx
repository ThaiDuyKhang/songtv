import { useEffect, useRef, useState } from 'react'
import { Clapperboard, Flame, Gift, Loader2, Search, Sparkles, TrendingUp, X } from 'lucide-react'
import { fmtViews, pdApi, usePdContinue, type PdItem, type PdTab } from '../lib/pinedrama'
import { PineDramaPlayer } from '../components/PineDramaPlayer'

/** Thẻ phim ngắn (poster dọc). */
export function PdCard({ it, onOpen, note }: { it: PdItem; onOpen: () => void; note?: string }) {
  return (
    <button onClick={onOpen} className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-white/[0.07] bg-ink-900 text-left transition hover:border-gold-500/40">
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-ink-800">
        {it.cover && <img src={it.cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />}
        {!!it.free && (
          <span className="absolute right-1.5 top-1.5 rounded bg-emerald-500 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-ink-950">MIỄN PHÍ</span>
        )}
        {(it.hot || it.isNew) && (
          <span className="absolute left-1.5 top-1.5 rounded bg-gold-500 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-ink-950">{it.hot ? 'HOT' : 'MỚI'}</span>
        )}
        {(note || it.episodes > 0) && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">{note || `${it.episodes} tập`}</span>
        )}
      </div>
      <p className="line-clamp-2 box-content min-h-[2.75em] px-2 pt-2 text-[12.5px] font-medium leading-snug text-chalk-100">{it.title}</p>
      <p className="mt-auto px-2 pb-2 pt-1 font-mono text-[10px] text-chalk-400">{it.views ? `${fmtViews(it.views)} lượt xem` : 'PineDrama'}</p>
    </button>
  )
}

/** Trang Phim ngắn: Thịnh hành / Gợi ý / tìm kiếm, cuộn tải thêm, Đang xem dở. */
export function PineDramaView() {
  const [tab, setTab] = useState<PdTab>('new')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<PdItem[]>([])
  const [cursor, setCursor] = useState('1')
  const [more, setMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<PdItem | null>(null)
  const cont = usePdContinue()
  const sentinel = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const gen = useRef(0)

  const load = async (reset: boolean) => {
    if (busy.current && !reset) return
    const g = reset ? ++gen.current : gen.current
    busy.current = true
    setLoading(true)
    setErr('')
    try {
      const c = reset ? '1' : cursor
      const page = query ? await pdApi.search(query, Number(c) || 1) : await pdApi.list(tab, c)
      if (g !== gen.current) return
      setItems((cur) => {
        const all = reset ? page.items : [...cur, ...page.items]
        const seen = new Set<string>()
        return all.filter((x) => !seen.has(x.id) && seen.add(x.id))
      })
      setCursor(String(page.cursor ?? page.page ?? Number(c) + 1))
      setMore(page.hasMore)
    } catch (e) {
      if (g === gen.current) setErr(e instanceof Error ? e.message : String(e))
      setMore(false)
    } finally {
      if (g === gen.current) {
        busy.current = false
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    // tải lại khi đổi tab / từ khoá (load gọi API rồi mới cập nhật danh sách)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, query])

  // cuộn tới cuối thì tải thêm
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more && !busy.current && void load(false), { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  })

  const tabBtn = (id: PdTab, label: string, Icon: typeof Flame) => (
    <button
      onClick={() => {
        setQuery('')
        setQ('')
        setTab(id)
      }}
      className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
        !query && tab === id ? 'bg-gold-500/15 text-gold-400 ring-1 ring-gold-500/40' : 'bg-white/[0.05] text-chalk-300 hover:text-chalk-100'
      }`}
    >
      <Icon size={15} /> {label}
    </button>
  )

  return (
    <div className="w-full px-[var(--section-px)] pb-24 pt-5 lg:pb-10">
      <div className="mb-4 flex items-center gap-2">
        <Clapperboard className="text-gold-500" size={22} />
        <h1 className="font-title text-[24px] font-bold text-chalk-100">Phim ngắn</h1>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-chalk-500">PineDrama · tiếng Việt</span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setQuery(q.trim())
        }}
        className="mb-4 flex items-center gap-2 rounded-xl border border-white/[0.09] bg-ink-900 px-3"
      >
        <Search size={16} className="text-chalk-500" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm phim ngắn: tổng tài, trọng sinh, báo thù…" className="min-w-0 flex-1 bg-transparent py-3 text-[14px] text-chalk-100 outline-none placeholder:text-chalk-500" />
        {q && (
          <button type="button" aria-label="Xoá" onClick={() => { setQ(''); setQuery('') }} className="text-chalk-400 hover:text-chalk-100">
            <X size={16} />
          </button>
        )}
      </form>
      <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1">
        {tabBtn('new', 'Mới nhất', Sparkles)}
        {tabBtn('trending', 'Thịnh hành', Flame)}
        {tabBtn('free', 'Xem miễn phí', Gift)}
        {tabBtn('top', 'Xem nhiều', TrendingUp)}
      </div>

      {!query && cont.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 font-title text-[16px] font-bold text-chalk-100">Đang xem dở</h2>
          <div className="no-scrollbar -mx-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto px-1 pb-2">
            {cont.slice(0, 20).map((r) => (
              <div key={r.id} className="w-[132px] shrink-0 snap-start sm:w-[150px]">
                <PdCard
                  it={{ id: r.id, title: r.title, cover: r.cover, episodes: r.episodes, views: 0, categories: '', tags: [], desc: '', hot: false, isNew: false, channel: '' }}
                  note={`Tập ${r.ep}${r.episodes ? `/${r.episodes}` : ''}`}
                  onOpen={() => setOpen({ id: r.id, title: r.title, cover: r.cover, episodes: r.episodes, views: 0, categories: '', tags: [], desc: '', hot: false, isNew: false, channel: '' })}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {query && <h2 className="mb-3 font-title text-[16px] font-bold text-chalk-100">Kết quả cho “{query}”</h2>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
        {items.map((it) => (
          <PdCard key={it.id} it={it} onOpen={() => setOpen(it)} />
        ))}
      </div>
      {err && <p className="mt-6 text-center text-[13px] text-red-300">{err}</p>}
      {loading && (
        <p className="mt-6 flex items-center justify-center gap-2 text-[13px] text-chalk-400">
          <Loader2 size={16} className="animate-spin" /> Đang tải…
        </p>
      )}
      {!loading && !err && !items.length && <p className="mt-6 text-center text-[13px] text-chalk-400">Không có phim nào.</p>}
      <div ref={sentinel} className="h-4" />

      {open && <PineDramaPlayer key={open.id} seed={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
