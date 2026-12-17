import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bookmark, Clock, Compass, FolderHeart, Loader2, LogIn, Search, Users, X } from 'lucide-react'
import {
  BiliError,
  SITE_NAME,
  biliApi,
  cardTarget,
  looksLikeLink,
  parseBiliLink,
  type BiliCard,
  type BiliChannel,
  type BiliSite,
  type BiliTarget,
  type BiliUser,
  type Page,
} from '../lib/biliVideo'
import { BiliChannelChip, BiliVideoCard } from '../components/BiliCards'

type Section = 'explore' | 'following' | 'favs' | 'later'
type Loader<T> = (pn: number, cursor?: string) => Promise<Page<T>>

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'

/** Danh sách có "Tải thêm". Mỗi lần đổi nguồn thì đổi `key` để làm mới hoàn toàn. */
function Feed<T extends BiliCard | BiliChannel>({
  load,
  render,
  empty,
  onLogin,
  header,
}: {
  load: Loader<T>
  render: (items: T[]) => React.ReactNode
  empty: string
  onLogin: () => void
  header?: (first: Page<T>) => React.ReactNode
}) {
  const [items, setItems] = useState<T[]>([])
  const [first, setFirst] = useState<Page<T> | null>(null)
  const [pn, setPn] = useState(1)
  const [cursor, setCursor] = useState<string | undefined>(undefined)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<BiliError | null>(null)
  const loadRef = useRef(load)

  const fetchPage = async (page: number, cur: string | undefined, append: boolean) => {
    try {
      const r = await loadRef.current(page, cur)
      if (!append) setFirst(r)
      setItems((prev) => {
        const base = append ? prev : []
        const key = (x: T) => ('kind' in x ? `${x.kind}:${x.id}` : `ch:${x.id}`)
        const seen = new Set(base.map(key))
        return [...base, ...r.items.filter((x) => !seen.has(key(x)))]
      })
      setHasMore(r.hasMore && r.items.length > 0)
      setCursor(r.cursor)
      setPn(page)
      setError(null)
    } catch (e) {
      setError(e instanceof BiliError ? e : new BiliError(String(e)))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void (async () => {
      await fetchPage(1, undefined, false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const more = () => {
    setLoading(true)
    void fetchPage(pn + 1, cursor, true)
  }

  return (
    <div>
      {first && header?.(first)}
      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          <span>{error.message}</span>
          {error.needLogin && (
            <button
              onClick={onLogin}
              className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3 py-1 text-[12.5px] font-semibold text-ink-950"
            >
              <LogIn size={13} /> Đăng nhập
            </button>
          )}
        </div>
      )}
      {items.length > 0 && render(items)}
      {!loading && !error && !items.length && <p className="py-10 text-center text-sm text-chalk-400">{empty}</p>}
      {loading && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-chalk-400">
          <Loader2 size={16} className="animate-spin" /> Đang tải…
        </div>
      )}
      {!loading && hasMore && (
        <div className="mt-6 flex justify-center">
          <button onClick={more} className="rounded-full bg-white/[0.07] px-5 py-2.5 text-sm text-chalk-200 transition hover:bg-white/[0.12]">
            Tải thêm
          </button>
        </div>
      )}
    </div>
  )
}

/** Thư mục yêu thích (bilibili.com). */
function Favorites({ onLogin, videos }: { onLogin: () => void; videos: (items: BiliCard[]) => React.ReactNode }) {
  const [folders, setFolders] = useState<{ id: string; title: string; count: number }[] | null>(null)
  const [active, setActive] = useState('')
  const [error, setError] = useState<BiliError | null>(null)

  useEffect(() => {
    biliApi
      .favs()
      .then((r) => {
        setFolders(r.items)
        setActive(r.items[0]?.id || '')
      })
      .catch((e) => setError(e instanceof BiliError ? e : new BiliError(String(e))))
  }, [])

  if (error)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
        {error.message}
        {error.needLogin && (
          <button onClick={onLogin} className="rounded-full bg-gold-500 px-3 py-1 text-[12.5px] font-semibold text-ink-950">
            Đăng nhập
          </button>
        )}
      </div>
    )
  if (!folders)
    return (
      <div className="flex justify-center py-8 text-chalk-400">
        <Loader2 className="animate-spin" size={18} />
      </div>
    )
  if (!folders.length) return <p className="py-10 text-center text-sm text-chalk-400">Chưa có thư mục yêu thích nào.</p>
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {folders.map((f) => (
          <button
            key={f.id}
            onClick={() => setActive(f.id)}
            className={`rounded-full px-3 py-1.5 text-[12.5px] transition ${
              active === f.id ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-300 hover:bg-white/[0.12]'
            }`}
          >
            {f.title} <span className="opacity-70">· {f.count}</span>
          </button>
        ))}
      </div>
      {active && (
        <Feed<BiliCard>
          key={active}
          load={(pn) => biliApi.fav(active, pn)}
          render={videos}
          empty="Thư mục trống."
          onLogin={onLogin}
        />
      )}
    </div>
  )
}

/** Duyệt video của bilibili.tv / bilibili.com: tìm kiếm, khám phá, kênh theo dõi, yêu thích. */
export function BiliVideos({
  site,
  user,
  channelReq,
  onChannelConsumed,
  onOpen,
  onLogin,
  onLive,
}: {
  site: BiliSite
  user: BiliUser | null | undefined
  /** Yêu cầu mở 1 kênh từ trình phát (n đổi mỗi lần bấm). */
  channelReq?: { id: string; name: string; n: number } | null
  onChannelConsumed?: () => void
  onOpen: (t: BiliTarget) => void
  onLogin: () => void
  onLive: (roomId: number) => void
}) {
  const [section, setSection] = useState<Section>('explore')
  const [box, setBox] = useState('')
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState<{ id: string; name: string } | null>(() =>
    channelReq ? { id: channelReq.id, name: channelReq.name } : null,
  )
  const [seenReq, setSeenReq] = useState(channelReq?.n ?? 0)
  if (channelReq && channelReq.n !== seenReq) {
    // có yêu cầu mới (bấm tên kênh trong trình phát) → mở kênh đó
    setSeenReq(channelReq.n)
    setChannel({ id: channelReq.id, name: channelReq.name })
  }
  useEffect(() => {
    if (channelReq) onChannelConsumed?.()
  }, [channelReq, onChannelConsumed])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const openChannel = (id: string, name: string) => {
    setChannel({ id, name })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const videos = (items: BiliCard[]) => (
    <div className={GRID}>
      {items.map((it) => (
        <BiliVideoCard
          key={`${it.kind}:${it.id}`}
          item={it}
          onOpen={() => onOpen(cardTarget(it))}
          onAuthor={it.authorId ? () => openChannel(it.authorId, it.author) : undefined}
        />
      ))}
    </div>
  )

  const channels = (items: BiliChannel[]) => (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((c) => (
        <BiliChannelChip key={c.id} ch={c} onOpen={() => openChannel(c.id, c.name)} />
      ))}
    </div>
  )

  const submit = async () => {
    const text = box.trim()
    setMsg('')
    if (!text) {
      setQuery('')
      return
    }
    if (!looksLikeLink(text)) {
      setChannel(null)
      setSection('explore')
      setQuery(text)
      return
    }
    let parsed = parseBiliLink(text)
    if (parsed && 'short' in parsed) {
      setBusy(true)
      try {
        const r = await biliApi.resolve(parsed.short)
        parsed = parseBiliLink(r.url)
      } catch (e) {
        setMsg(e instanceof BiliError ? e.message : 'Không mở được link rút gọn.')
        return
      } finally {
        setBusy(false)
      }
    }
    if (parsed && 'target' in parsed) onOpen(parsed.target)
    else if (parsed && 'live' in parsed) onLive(parsed.live)
    else setMsg('Chưa nhận ra link này. Dán link video bilibili.tv/…/video/…, bilibili.com/video/BV…, hoặc gõ từ khoá để tìm.')
  }

  const tabs: { id: Section; label: string; icon: typeof Compass }[] = [
    { id: 'explore', label: 'Khám phá', icon: Compass },
    { id: 'following', label: 'Kênh đang theo dõi', icon: Users },
    ...(site === 'cn'
      ? [
          { id: 'favs' as const, label: 'Yêu thích', icon: FolderHeart },
          { id: 'later' as const, label: 'Xem sau', icon: Clock },
        ]
      : []),
  ]

  const userKey = user?.id || 'guest'

  return (
    <div>
      {/* Ô tìm kiếm / dán link */}
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/[0.09] bg-ink-900 px-3 py-2.5">
          <Search size={16} className="shrink-0 text-chalk-400" />
          <input
            value={box}
            onChange={(e) => setBox(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
            placeholder={`Tìm video trên ${SITE_NAME[site]} hoặc dán link bất kỳ…`}
            className="min-w-0 flex-1 bg-transparent text-sm text-chalk-100 outline-none placeholder:text-chalk-500"
          />
          {box && (
            <button
              onClick={() => {
                setBox('')
                setQuery('')
                setMsg('')
              }}
              className="text-chalk-400 hover:text-chalk-100"
              aria-label="Xoá"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          onClick={() => void submit()}
          className="flex items-center gap-1.5 rounded-xl bg-gold-500 px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-110"
        >
          {busy && <Loader2 size={14} className="animate-spin" />} Tìm / Mở
        </button>
      </div>
      {msg && <p className="mb-4 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-300">{msg}</p>}

      {channel ? (
        <section>
          <button
            onClick={() => setChannel(null)}
            className="mb-4 flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-sm text-chalk-200 hover:bg-white/[0.12]"
          >
            <ArrowLeft size={15} /> Quay lại
          </button>
          <Feed<BiliCard>
            key={`ch:${site}:${channel.id}:${userKey}`}
            load={(pn) => biliApi.channel(site, channel.id, pn)}
            render={videos}
            empty="Kênh này chưa có video công khai."
            onLogin={onLogin}
            header={(first) => (
              <div className="mb-5 flex items-center gap-3">
                {first.info?.face && (
                  <img src={first.info.face} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" />
                )}
                <div className="min-w-0">
                  <h2 className="truncate font-title text-xl font-bold text-chalk-100">{first.info?.name || channel.name}</h2>
                  <p className="line-clamp-2 text-[12.5px] text-chalk-400">
                    {[first.info?.fans && `${first.info.fans} người theo dõi`, first.info?.sign].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
            )}
          />
        </section>
      ) : query ? (
        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="truncate text-sm text-chalk-300">
              Kết quả cho <b className="text-chalk-100">“{query}”</b> trên {SITE_NAME[site]}
            </h2>
            <button onClick={() => setQuery('')} className="shrink-0 text-[12.5px] text-gold-400 hover:underline">
              Xoá tìm kiếm
            </button>
          </div>
          <Feed<BiliCard>
            key={`q:${site}:${query}:${userKey}`}
            load={(pn) => biliApi.search(site, query, pn)}
            render={videos}
            empty="Không tìm thấy video nào."
            onLogin={onLogin}
            header={(first) =>
              first.channels?.length ? (
                <div className="mb-5">
                  <p className="mb-2 text-[12px] uppercase tracking-wider text-chalk-400">Kênh</p>
                  {channels(first.channels)}
                </div>
              ) : null
            }
          />
        </section>
      ) : (
        <section>
          <div className="mb-4 flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setSection(t.id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] transition ${
                  section === t.id ? 'bg-white/10 text-gold-400' : 'bg-white/[0.04] text-chalk-300 hover:bg-white/[0.08]'
                }`}
              >
                <t.icon size={15} /> {t.label}
              </button>
            ))}
          </div>

          {section !== 'explore' && !user ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 px-6 py-10 text-center">
              <Bookmark className="text-gold-500" />
              <p className="max-w-sm text-sm text-chalk-300">
                Đăng nhập tài khoản {SITE_NAME[site]} để xem kênh đang theo dõi
                {site === 'cn' ? ', thư mục yêu thích và danh sách xem sau' : ''}.
              </p>
              <button
                onClick={onLogin}
                className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 text-sm font-semibold text-ink-950"
              >
                <LogIn size={15} /> Đăng nhập
              </button>
            </div>
          ) : section === 'explore' ? (
            <Feed<BiliCard>
              key={`home:${site}:${userKey}`}
              load={(pn) => biliApi.home(site, pn)}
              render={videos}
              empty="Chưa lấy được video gợi ý — thử tìm kiếm hoặc dán link."
              onLogin={onLogin}
            />
          ) : section === 'following' ? (
            <Feed<BiliChannel>
              key={`fl:${site}:${userKey}`}
              load={(pn, cursor) => biliApi.following(site, site === 'cn' ? String(pn) : cursor)}
              render={channels}
              empty="Bạn chưa theo dõi kênh nào."
              onLogin={onLogin}
            />
          ) : section === 'favs' ? (
            <Favorites key={userKey} onLogin={onLogin} videos={videos} />
          ) : (
            <Feed<BiliCard> key={`later:${userKey}`} load={() => biliApi.later()} render={videos} empty="Danh sách xem sau trống." onLogin={onLogin} />
          )}
        </section>
      )}
    </div>
  )
}
