import { useEffect, useRef, useState } from 'react'
import { Compass, Heart, Home as HomeIcon, Loader2, CalendarDays, Clapperboard, PlusCircle, Search, Settings2, Tv, TvMinimalPlay, X } from 'lucide-react'
import { brandName, siteAsset, useSite } from './lib/site'
import { AccountMenu, type AccountNav } from './components/AccountMenu'
import { PineDramaView } from './views/PineDrama'
import { EpgView } from './views/Epg'
import type { CatalogIndex, Channel, SearchRow } from './lib/types'
import { findChannel, loadCountry, loadFeatured, loadIndex, loadLogos, loadSearchRows } from './lib/catalog'
import { useStore } from './lib/store'
import { Home } from './views/Home'
import { Browse } from './views/Browse'
import { Library } from './views/Library'
import { ImportView } from './views/ImportView'
import { Bilibili, type BiliReq } from './views/Bilibili'
import { BiliSearch } from './components/BiliSearch'
import { Settings } from './views/Settings'
import { Player } from './components/Player'
import { ChannelLogo } from './components/ChannelCard'
import { Flag } from './components/Flag'
import { arrange, useLayout } from './lib/layout'

type View = 'home' | 'browse' | 'bili' | 'phimngan' | 'lichphatsong' | 'library' | 'import' | 'settings'

const NAV: { id: View; label: string; icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Trang chủ', icon: HomeIcon },
  { id: 'browse', label: 'Kênh', icon: Compass },
  { id: 'bili', label: 'Bilibili', icon: TvMinimalPlay },
  { id: 'phimngan', label: 'Phim ngắn', icon: Clapperboard },
  { id: 'lichphatsong', label: 'Lịch phát sóng', icon: CalendarDays },
  { id: 'library', label: 'Thư viện', icon: Heart },
  { id: 'import', label: 'Nhập nguồn', icon: PlusCircle },
]

export default function App() {
  const { custom } = useStore()
  useLayout()
  const site = useSite()
  const nav = arrange('nav', NAV, (n) => n.id).filter((n) => (n.id !== 'phimngan' || site.pineDrama !== '0') && (n.id !== 'lichphatsong' || site.epg !== '0'))
  const [libTab, setLibTab] = useState<{ tab: 'fav' | 'recent'; n: number } | null>(null)
  const [view, setView] = useState<View>(() => {
    // Cho phép mở thẳng một tab bằng đường dẫn, ví dụ /#bili
    const h = typeof location !== 'undefined' ? location.hash.replace('#', '') : ''
    return (['home', 'browse', 'bili', 'library', 'import', 'settings'] as string[]).includes(h) ? (h as View) : 'home'
  })
  const [index, setIndex] = useState<CatalogIndex | null>(null)
  const [featured, setFeatured] = useState<Channel[]>([])
  const [vnChannels, setVnChannels] = useState<Channel[]>([])
  const [country, setCountry] = useState('VN')
  const [category, setCategory] = useState('')
  const [active, setActive] = useState<Channel | null>(null)
  const [related, setRelated] = useState<Channel[]>([])

  const [searchOpen, setSearchOpen] = useState(false)
  const [biliReq, setBiliReq] = useState<BiliReq | null>(null)
  // menu tài khoản ở thanh trên → mở đúng trang
  const accountNav = (to: AccountNav) => {
    if (to === 'fav' || to === 'recent') {
      setLibTab({ tab: to, n: Date.now() })
      setView('library')
    } else if (to === 'bili') {
      setBiliReq({ kind: 'login', n: Date.now() })
      setView('bili')
    } else if (to === 'continue' || to === 'following') {
      setBiliReq({ kind: 'section', section: to === 'following' ? 'following' : 'explore', n: Date.now() })
      setView('bili')
    } else setView('settings')
    window.scrollTo({ top: 0 })
  }
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<SearchRow[] | null>(null)
  const [results, setResults] = useState<SearchRow[]>([])
  const [searching, setSearching] = useState(false)
  const [logos, setLogos] = useState<Record<string, string>>({})
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!searchOpen || Object.keys(logos).length) return
    loadLogos().then(setLogos).catch(() => undefined)
  }, [searchOpen, logos])

  useEffect(() => {
    loadIndex().then(setIndex).catch(() => undefined)
    loadFeatured().then(setFeatured).catch(() => undefined)
    loadCountry('VN').then(setVnChannels).catch(() => undefined)
  }, [])

  useEffect(() => {
    const needle = query.trim().toLowerCase()
    if (needle.length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    let alive = true
    setSearching(true)
    const timer = setTimeout(async () => {
      try {
        const all = rows || (await loadSearchRows())
        if (!alive) return
        if (!rows) setRows(all)
        setResults(all.filter((r) => r[0].toLowerCase().includes(needle)).slice(0, 40))
      } finally {
        if (alive) setSearching(false)
      }
    }, 220)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query, rows])

  useEffect(() => {
    if (!active) {
      setRelated([])
      return
    }
    let alive = true
    if (active.c === 'CUS') {
      setRelated(custom.filter((c) => c.id !== active.id).slice(0, 24))
      return
    }
    loadCountry(active.c)
      .then((list) => {
        if (!alive) return
        const cat = active.g[0]
        const same = list.filter((c) => c.id !== active.id && (!cat || c.g.includes(cat)))
        setRelated((same.length ? same : list.filter((c) => c.id !== active.id)).slice(0, 30))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [active?.id, custom])

  const openChannel = (ch: Channel) => {
    setActive(ch)
    setSearchOpen(false)
  }

  const pickSearchResult = async (row: SearchRow) => {
    setSearching(true)
    const ch = await findChannel(row[1], row[2])
    setSearching(false)
    if (ch) {
      setActive(ch)
      setSearchOpen(false)
      setQuery('')
    }
  }

  const goCountry = (code: string) => {
    setCountry(code)
    setCategory('')
    setView('browse')
  }
  const goCategory = (id: string) => {
    setCategory(id)
    setView('browse')
  }


  return (
    <div className="min-h-screen bg-ink-950 text-chalk-100">
      {/* Rail desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[78px] flex-col items-center gap-2 border-r border-white/[0.06] bg-ink-900/80 pb-5 backdrop-blur lg:flex">
        {/* logo: cao đúng bằng thanh đầu trang, căn giữa cột */}
        <button
          onClick={() => setView('home')}
          className="mb-2 flex h-[65px] w-full shrink-0 items-center justify-center border-b border-white/[0.06]"
          aria-label={brandName(site)}
        >
          {site.logo ? (
            <img src={siteAsset(site.logo)} alt="" className="h-10 w-10 object-contain" />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gold-500 text-ink-950 shadow-glow">
              <Tv size={20} />
            </span>
          )}
        </button>
        {nav.map((n) => (
          <button
            key={n.id}
            onClick={() => setView(n.id)}
            title={n.label}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
              view === n.id ? 'bg-white/10 text-gold-400' : 'text-chalk-400 hover:bg-white/[0.06] hover:text-chalk-100'
            }`}
          >
            <n.icon size={19} />
          </button>
        ))}
        <button
          onClick={() => setSearchOpen(true)}
          className="mt-auto flex h-11 w-11 items-center justify-center rounded-xl text-chalk-400 transition hover:bg-white/[0.06] hover:text-chalk-100"
          aria-label="Tìm kênh"
        >
          <Search size={19} />
        </button>
        <button
          onClick={() => setView('settings')}
          title="Cài đặt"
          aria-label="Cài đặt"
          className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
            view === 'settings' ? 'bg-white/10 text-gold-400' : 'text-chalk-400 hover:bg-white/[0.06] hover:text-chalk-100'
          }`}
        >
          <Settings2 size={19} />
        </button>
      </aside>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/85 pt-[env(safe-area-inset-top)] backdrop-blur-lg lg:pl-[78px]">
        <div className="flex items-center gap-2 px-[clamp(0.75rem,4vw,2.25rem)] py-2.5 sm:gap-3 sm:py-3 lg:h-16 lg:py-0">
          <button onClick={() => setView('home')} className="flex items-center gap-2 lg:hidden" aria-label={brandName(site)}>
            {site.logo ? (
              <img src={siteAsset(site.logo)} alt="" className="h-9 w-9 object-contain" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-500 text-ink-950">
                <Tv size={17} />
              </span>
            )}
          </button>
          <div className="hidden min-w-0 lg:block">
            <p className="font-title text-[15px] font-extrabold tracking-tight text-chalk-100">
              {site.name}
              <span className="text-gold-500">{site.nameAccent}</span>
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-400">
              {site.tagline || (index ? `${index.total_channels.toLocaleString('vi-VN')} kênh · ${index.countries.length} quốc gia` : 'Đang tải...')}
            </p>
          </div>

          <button
            onClick={() => setSearchOpen(true)}
            className="ml-auto flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-sm text-chalk-400 transition hover:border-white/20 lg:max-w-[420px]"
          >
            <Search size={15} className="shrink-0" />
            <span className="min-w-0 truncate">{site.biliSearch === '0' ? 'Tìm kênh truyền hình…' : 'Tìm kênh TV, kênh hoặc video Bilibili…'}</span>
          </button>
          <AccountMenu onNav={accountNav} />
          <button
            onClick={() => setView('settings')}
            aria-label="Cài đặt"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 lg:hidden ${
              view === 'settings' ? 'text-gold-400' : 'text-chalk-300'
            }`}
          >
            <Settings2 size={17} />
          </button>
        </div>
      </header>

      <main className="lg:pl-[78px]">
        {view === 'home' && (
          <Home
            index={index}
            featured={featured}
            vn={vnChannels}
            onPlay={openChannel}
            onCountry={goCountry}
            onCategory={goCategory}
            onOpenBili={() => setView('bili')}
            onOpenPd={() => setView('phimngan')}
          />
        )}
        {view === 'browse' && (
          <Browse
            index={index}
            country={country}
            setCountry={setCountry}
            category={category}
            setCategory={setCategory}
            custom={custom}
            onPlay={openChannel}
          />
        )}
        {view === 'bili' && <Bilibili onOpenSettings={() => setView('settings')} req={biliReq} />}
        {view === 'settings' && <Settings />}
        {view === 'library' && <Library
            onPlay={openChannel}
            onBrowse={() => setView('browse')}
            tabReq={libTab}
            onBili={(t) => {
              setBiliReq({ kind: 'video', target: t, n: Date.now() })
              setView('bili')
            }}
          />}
        {view === 'phimngan' && <PineDramaView />}
        {view === 'lichphatsong' && <EpgView onPlay={openChannel} />}
        {view === 'import' && <ImportView onPlay={openChannel} />}
      </main>

      {/* Bottom nav mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-white/[0.08] bg-ink-900/95 px-1 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur lg:hidden">
        {nav.map((n) => (
          <button
            key={n.id}
            onClick={() => setView(n.id)}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-[10.5px] font-semibold transition ${
              view === n.id ? 'text-gold-400' : 'text-chalk-400'
            }`}
          >
            <n.icon size={19} className="shrink-0" />
            <span className="block max-w-full truncate">{n.label}</span>
          </button>
        ))}
      </nav>

      {/* Search overlay */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-ink-950/80 backdrop-blur-sm" onClick={() => setSearchOpen(false)}>
          <div
            className="mx-auto mt-[calc(8vh+env(safe-area-inset-top))] w-[min(100%-2rem,640px)] overflow-hidden rounded-2xl border border-white/10 bg-ink-900 shadow-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-3">
              <Search size={16} className="text-chalk-400" />
              <input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tên kênh TV, kênh hoặc video Bilibili…"
                className="min-w-0 flex-1 bg-transparent text-sm text-chalk-100 outline-none placeholder:text-chalk-400"
              />
              {searching && <Loader2 size={15} className="animate-spin text-chalk-400" />}
              <button onClick={() => setSearchOpen(false)} className="rounded-lg p-1 text-chalk-400 hover:text-chalk-100">
                <X size={17} />
              </button>
            </div>
            <div className="max-h-[58vh] overflow-y-auto p-2">
              {query.trim().length < 2 && (
                <p className="px-3 py-6 text-center text-xs text-chalk-400">Gõ ít nhất 2 ký tự để tìm kênh truyền hình, kênh và video Bilibili.</p>
              )}
              {query.trim().length >= 2 && !searching && results.length === 0 && (
                <p className="px-3 py-3 text-center text-xs text-chalk-400">Không có kênh truyền hình nào tên như vậy.</p>
              )}
              {results.length > 0 && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-chalk-500">Kênh truyền hình</p>}
              {results.map((r) => (
                <button
                  key={r[1]}
                  onClick={() => pickSearchResult(r)}
                  className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-white/[0.06]"
                >
                  <span className="h-9 w-14 shrink-0 overflow-hidden rounded-lg">
                    <ChannelLogo ch={{ id: r[1], n: r[0], l: logos[r[1]] || '', g: [], c: r[2], s: [], w: '', x: r[3], o: 0 }} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-chalk-100">{r[0]}</span>
                  <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-chalk-400">
                    <Flag code={r[2]} className="h-[9px] w-[13px]" />
                    {r[2]}
                  </span>
                </button>
              ))}
              {site.biliSearch !== '0' && <BiliSearch
                query={query}
                onPick={(r) => {
                  setBiliReq({ ...r, n: Date.now() } as BiliReq)
                  setView('bili')
                  setSearchOpen(false)
                }}
              />}
            </div>
          </div>
        </div>
      )}

      {active && (
        <Player channel={active} onClose={() => setActive(null)} onSelect={setActive} related={related} />
      )}
    </div>
  )
}
