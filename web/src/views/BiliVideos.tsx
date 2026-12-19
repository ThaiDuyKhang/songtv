import { useSite } from '../lib/site'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Compass, History, Loader2, LogIn, Plus, RefreshCw, Search, Sparkles, Users, X } from 'lucide-react'
import {
  BiliError,
  biliApi,
  cardTarget,
  looksLikeLink,
  parseBiliLink,
  type BiliCard,
  type BiliChannel,
  type BiliTarget,
  type BiliUser,
  type HomeRow,
  type Page,
  resumeCard,
} from '../lib/biliVideo'
import { isFollowing, toggleFollow, useFollows, type Follow } from '../lib/follows'
import { useContinue } from '../lib/resume'
import { BiliChannelChip, BiliVideoCard } from '../components/BiliCards'
import { arrange, useLayout } from '../lib/layout'
import { getBridgeBase } from '../lib/bili'

type Section = 'explore' | 'following'
type Loader<T> = (pn: number, cursor?: string) => Promise<Page<T>>

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'

function ErrorBox({ error, onLogin }: { error: BiliError; onLogin: () => void }) {
  return (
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
  )
}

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
      {error && <ErrorBox error={error} onLogin={onLogin} />}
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

/** Một hàng cuộn ngang như trang chủ Bilibili. */
function RowStrip({
  title,
  items,
  onOpen,
  onAuthor,
  onMore,
  icon,
}: {
  title: string
  items: BiliCard[]
  onOpen: (c: BiliCard) => void
  onAuthor: (c: BiliCard) => void
  onMore?: () => void
  icon?: React.ReactNode
}) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-title text-[16px] font-bold text-chalk-100">
          {icon}
          {title}
        </h2>
        {onMore && (
          <button onClick={onMore} className="flex items-center gap-0.5 text-[12.5px] font-semibold text-gold-400 hover:text-gold-300">
            Xem thêm <ChevronRight size={14} />
          </button>
        )}
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2">
        {items.map((it) => (
          <div key={`${it.kind}:${it.id}`} className="w-[170px] shrink-0 snap-start sm:w-[200px]">
            <BiliVideoCard item={it} onOpen={() => onOpen(it)} onAuthor={it.authorId ? () => onAuthor(it) : undefined} />
          </div>
        ))}
      </div>
    </section>
  )
}

/** Trang chủ: video mới từ kênh theo dõi (khi đã đăng nhập) + các hàng đề xuất. */
function Explore({
  user,
  onOpen,
  onAuthor,
  onMore,
  onFollowing,
  onLogin,
}: {
  user: BiliUser | null | undefined
  onOpen: (c: BiliCard) => void
  onAuthor: (c: BiliCard) => void
  onMore: (row: { key: string; title: string }) => void
  onFollowing: () => void
  onLogin: () => void
}) {
  const [rows, setRows] = useState<HomeRow[] | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [error, setError] = useState<BiliError | null>(null)
  const [feed, setFeed] = useState<BiliCard[]>([])
  const [oldBridge, setOldBridge] = useState(false)
  useLayout()
  const follows = useFollows()
  const mids = follows.map((f) => f.id)
  const midsKey = mids.join(',')
  const cont = useContinue()

  useEffect(() => {
    let alive = true
    biliApi
      .home()
      .then((r) => {
        if (!alive) return
        setRows(r.rows)
        setErrors(r.errors || [])
      })
      .catch((e) => {
        if (!alive) return
        setError(e instanceof BiliError ? e : new BiliError(String(e)))
        // Cầu nối mới không bao giờ báo "cần đăng nhập" cho trang chủ → lỗi này nghĩa là VPS còn chạy bản cũ
        fetch(`${getBridgeBase()}/health`)
          .then((r) => r.json())
          .then((h) => alive && setOldBridge(!(h?.features || []).includes('home2')))
          .catch(() => undefined)
      })
    if (user || mids.length) {
      biliApi
        .feed(1, false, mids)
        .then((r) => alive && setFeed(r.items.slice(0, 16)))
        .catch(() => undefined)
    }
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, midsKey])

  return (
    <div>
      {oldBridge ? (
        <div className="mb-5 rounded-xl border border-gold-500/30 bg-gold-500/[0.08] px-4 py-3 text-[13px] leading-relaxed text-chalk-200">
          <b>Cầu nối trên VPS đang chạy bản cũ</b>, nên trang chủ báo "cần đăng nhập" dù bạn đã đăng nhập. Cập nhật cầu nối trên VPS:
          <code className="mt-1.5 block rounded-lg bg-ink-950 px-3 py-2 font-mono text-[12px] text-chalk-100">
            cd /www/wwwroot/songtv && git pull && pm2 restart bilibili-bridge
          </code>
          <span className="mt-1 block text-[12px] text-chalk-400">Chạy bằng Node project của aaPanel thì git pull rồi bấm Restart. Kiểm tra: mở {getBridgeBase()}/health, trong "features" phải có "home2".</span>
        </div>
      ) : (
        error && <ErrorBox error={error} onLogin={onLogin} />
      )}
      {!user && user !== undefined && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 px-4 py-3 text-sm text-chalk-300">
          Đăng nhập bilibili.tv để xem chất lượng cao hơn. Theo dõi kênh không cần đăng nhập Bilibili: mở trang kênh rồi bấm Theo dõi.
          <button onClick={onLogin} className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3 py-1.5 text-[12.5px] font-semibold text-ink-950">
            <LogIn size={13} /> Đăng nhập
          </button>
        </div>
      )}
      {rows === null && !error && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-chalk-400">
          <Loader2 size={16} className="animate-spin" /> Đang tải trang chủ…
        </div>
      )}
      {cont.length > 0 && (
        <RowStrip
          title="Xem tiếp"
          icon={<History size={16} className="text-gold-500" />}
          items={cont.map(resumeCard)}
          onOpen={onOpen}
          onAuthor={onAuthor}
        />
      )}
      {arrange('bili', [{ key: 'feed', title: 'Mới từ kênh bạn theo dõi', items: user || mids.length ? feed : [], hasMore: true }, ...(rows || [])], (r) => r.key)
        .filter((r) => r.items.length)
        .map((r) => (
          <RowStrip
            key={r.key}
            title={r.title}
            icon={
              r.key === 'feed' ? <Users size={16} className="text-gold-500" /> : r.key === 'recommend' ? <Sparkles size={16} className="text-gold-500" /> : undefined
            }
            items={r.items}
            onOpen={onOpen}
            onAuthor={onAuthor}
            onMore={r.key === 'feed' ? onFollowing : () => onMore(r)}
          />
        ))}
      {rows && !rows.length && (
        <p className="py-10 text-center text-sm text-chalk-400">Chưa lấy được video — thử tìm kiếm hoặc dán link.</p>
      )}
      {errors.length > 0 && (
        <details className="mt-2 text-[11.5px] text-chalk-500">
          <summary className="cursor-pointer">Một số mục không tải được ({errors.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

/** Theo dõi: bảng tin video mới nhất từ mọi kênh, lọc theo từng kênh, danh sách kênh. */
function Following({
  onLogin,
  videos,
  channels,
}: {
  onLogin: () => void
  videos: (items: BiliCard[]) => React.ReactNode
  channels: (items: BiliChannel[]) => React.ReactNode
}) {
  const [filter, setFilter] = useState<'all' | 'list' | BiliChannel>('all')
  const [biliChans, setChans] = useState<BiliChannel[]>([])
  const [rev, setRev] = useState(0)
  useLayout()
  // Kênh theo dõi trong SóngTV (đồng bộ qua tài khoản SóngTV) + kênh theo dõi trên Bilibili (nếu đăng nhập)
  const follows = useFollows()
  const mids = follows.map((f) => f.id)
  const asChan = (f: Follow): BiliChannel => ({ site: 'tv', id: f.id, name: f.name, face: f.face, sign: '', fans: '' })
  const chans = [...follows.map(asChan), ...biliChans.filter((c) => !follows.some((f) => f.id === c.id))]

  const chip = (active: boolean) =>
    `flex shrink-0 items-center gap-2 rounded-full py-1.5 pr-3.5 text-[12.5px] transition ${
      active ? 'bg-gold-500 text-ink-950 font-semibold' : 'bg-white/[0.06] text-chalk-300 hover:bg-white/[0.12]'
    }`

  return (
    <div>
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button onClick={() => setFilter('all')} className={`${chip(filter === 'all')} pl-3.5`}>
          Mới nhất
        </button>
        {arrange('biliChannels', chans, (c) => c.id).map((c) => (
          <button key={c.id} onClick={() => setFilter(c)} className={`${chip(typeof filter === 'object' && filter.id === c.id)} pl-1`}>
            {c.face ? (
              <img src={c.face} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded-full object-cover" />
            ) : (
              <span className="h-6 w-6 rounded-full bg-white/10" />
            )}
            <span className="max-w-[140px] truncate">{c.name}</span>
          </button>
        ))}
        <button onClick={() => setFilter('list')} className={`${chip(filter === 'list')} pl-3.5`}>
          <Users size={13} /> Tất cả kênh{chans.length ? ` · ${chans.length}` : ''}
        </button>
      </div>

      {filter === 'all' && (
        <Feed<BiliCard>
          key={`feed:${rev}:${mids.join(',')}`}
          load={async (pn) => {
            const r = await biliApi.feed(pn, rev > 0 && pn === 1, mids)
            if (r.channels) setChans(r.channels)
            return r
          }}
          render={videos}
          empty="Các kênh bạn theo dõi chưa có video mới."
          onLogin={onLogin}
          header={(first) => (
            <div className="mb-3 flex items-center justify-between text-[12px] text-chalk-400">
              <span>Video mới nhất từ {first.channels?.length ?? chans.length} kênh, xếp mới → cũ</span>
              <button onClick={() => setRev((n) => n + 1)} className="flex items-center gap-1 hover:text-chalk-200">
                <RefreshCw size={12} /> Làm mới
              </button>
            </div>
          )}
        />
      )}
      {filter === 'list' && (
        <Feed<BiliChannel>
          key={`list:${mids.length}`}
          load={async (_pn, cursor) => {
            // trang đầu: kênh theo dõi trong SóngTV, sau đó tới danh sách trên Bilibili (nếu đã đăng nhập)
            const local = !cursor ? follows.map(asChan) : []
            try {
              const r = await biliApi.following('tv', cursor)
              return { ...r, items: [...local, ...r.items.filter((c) => !follows.some((f) => f.id === c.id))] }
            } catch (e) {
              if (local.length) return { items: local, hasMore: false }
              throw e
            }
          }}
          render={channels}
          empty="Bạn chưa theo dõi kênh nào."
          onLogin={onLogin}
        />
      )}
      {typeof filter === 'object' && (
        <Feed<BiliCard>
          key={`ch:${filter.id}`}
          load={(pn) => biliApi.channel('tv', filter.id, pn)}
          render={videos}
          empty="Kênh này chưa có video công khai."
          onLogin={onLogin}
        />
      )}
    </div>
  )
}

/** Duyệt video bilibili.tv: trang chủ, theo dõi, tìm kiếm, trang kênh. */
export function BiliVideos({
  user,
  channelReq,
  sectionReq,
  onChannelConsumed,
  onOpen,
  onLogin,
}: {
  user: BiliUser | null | undefined
  /** Yêu cầu mở mục (Trang chủ / Kênh đang theo dõi) từ menu tài khoản. */
  sectionReq?: { section: Section; n: number } | null
  /** Yêu cầu mở 1 kênh từ trình phát (n đổi mỗi lần bấm). */
  channelReq?: { id: string; name: string; n: number } | null
  onChannelConsumed?: () => void
  onOpen: (t: BiliTarget) => void
  onLogin: () => void
}) {
  const [section, setSection] = useState<Section>(sectionReq?.section || 'explore')
  const [seenSection, setSeenSection] = useState(sectionReq?.n ?? 0)
  const [box, setBox] = useState('')
  const [query, setQuery] = useState('')
  const [channel, setChannel] = useState<{ id: string; name: string } | null>(() =>
    channelReq ? { id: channelReq.id, name: channelReq.name } : null,
  )
  const [moreRow, setMoreRow] = useState<{ key: string; title: string } | null>(null)
  const [seenReq, setSeenReq] = useState(channelReq?.n ?? 0)
  if (channelReq && channelReq.n !== seenReq) {
    setSeenReq(channelReq.n)
    setChannel({ id: channelReq.id, name: channelReq.name })
  }
  if (sectionReq && sectionReq.n !== seenSection) {
    setSeenSection(sectionReq.n)
    setSection(sectionReq.section)
    setChannel(null)
    setMoreRow(null)
    setQuery('')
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
  const openCard = (c: BiliCard) => onOpen(cardTarget(c))
  const openAuthor = (c: BiliCard) => openChannel(c.authorId, c.author)

  const videos = (items: BiliCard[]) => (
    <div className={GRID}>
      {items.map((it) => (
        <BiliVideoCard
          key={`${it.kind}:${it.id}`}
          item={it}
          onOpen={() => openCard(it)}
          onAuthor={it.authorId ? () => openAuthor(it) : undefined}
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
      setMoreRow(null)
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
    if (parsed && 'target' in parsed && parsed.target.site === 'tv') onOpen(parsed.target)
    else setMsg('Chưa nhận ra link này. Dán link video dạng bilibili.tv/vi/video/… hoặc bilibili.tv/vi/play/…, hoặc gõ từ khoá để tìm.')
  }

  const back = (
    <button
      onClick={() => {
        setChannel(null)
        setMoreRow(null)
      }}
      className="mb-4 flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-sm text-chalk-200 hover:bg-white/[0.12]"
    >
      <ArrowLeft size={15} /> Quay lại
    </button>
  )

  const userKey = user?.id || 'guest'
  const followCount = useFollows().length
  const site = useSite()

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
            placeholder={site.biliSearch === '0' ? 'Dán link video bilibili.tv…' : 'Tìm video trên bilibili.tv hoặc dán link…'}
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
          {back}
          <Feed<BiliCard>
            key={`ch:${channel.id}:${userKey}`}
            load={(pn) => biliApi.channel('tv', channel.id, pn)}
            render={videos}
            empty="Kênh này chưa có video công khai."
            onLogin={onLogin}
            header={(first) => (
              <div className="mb-5 flex items-center gap-3">
                {first.info?.face && (
                  <img src={first.info.face} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-title text-xl font-bold text-chalk-100">{first.info?.name || channel.name}</h2>
                  <p className="line-clamp-2 text-[12.5px] text-chalk-400">
                    {[first.info?.fans && `${first.info.fans} người theo dõi`, first.info?.sign].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <FollowButton id={channel.id} name={first.info?.name || channel.name} face={first.info?.face || ''} />
              </div>
            )}
          />
        </section>
      ) : moreRow ? (
        <section>
          {back}
          <h2 className="mb-4 font-title text-xl font-bold text-chalk-100">{moreRow.title}</h2>
          <Feed<BiliCard>
            key={`row:${moreRow.key}:${userKey}`}
            load={(pn) => biliApi.row(moreRow.key, pn)}
            render={videos}
            empty="Không có video."
            onLogin={onLogin}
          />
        </section>
      ) : query ? (
        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="truncate text-sm text-chalk-300">
              Kết quả cho <b className="text-chalk-100">“{query}”</b>
            </h2>
            <button onClick={() => setQuery('')} className="shrink-0 text-[12.5px] text-gold-400 hover:underline">
              Xoá tìm kiếm
            </button>
          </div>
          <Feed<BiliCard>
            key={`q:${query}:${userKey}`}
            load={(pn) => biliApi.search('tv', query, pn)}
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
          <div className="mb-5 flex flex-wrap gap-2">
            {(
              [
                ['explore', 'Trang chủ', Compass],
                ['following', 'Kênh đang theo dõi', Users],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setSection(id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] transition ${
                  section === id ? 'bg-white/10 text-gold-400' : 'bg-white/[0.04] text-chalk-300 hover:bg-white/[0.08]'
                }`}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>

          {section === 'explore' ? (
            <Explore
              key={userKey}
              user={user}
              onOpen={openCard}
              onAuthor={openAuthor}
              onMore={setMoreRow}
              onFollowing={() => setSection('following')}
              onLogin={onLogin}
            />
          ) : !user && !followCount ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 px-6 py-10 text-center">
              <Users className="text-gold-500" />
              <p className="max-w-sm text-sm text-chalk-300">
                Chưa theo dõi kênh nào. Tìm kênh (gõ tên kênh vào ô tìm kiếm), mở trang kênh rồi bấm <b>Theo dõi</b> — không cần tài khoản Bilibili.
                Hoặc đăng nhập bilibili.tv để dùng danh sách theo dõi sẵn có.
              </p>
              <button
                onClick={onLogin}
                className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 text-sm font-semibold text-ink-950"
              >
                <LogIn size={15} /> Đăng nhập
              </button>
            </div>
          ) : (
            <Following key={userKey} onLogin={onLogin} videos={videos} channels={channels} />
          )}
        </section>
      )}
    </div>
  )
}

/** Theo dõi kênh trong SóngTV (không cần tài khoản Bilibili, đồng bộ qua tài khoản SóngTV). */
function FollowButton({ id, name, face }: { id: string; name: string; face: string }) {
  useFollows()
  const on = isFollowing(id)
  return (
    <button
      onClick={() => toggleFollow({ id, name, face })}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
        on ? 'bg-white/[0.08] text-chalk-200 hover:bg-white/[0.14]' : 'bg-gold-500 text-ink-950 hover:bg-gold-400'
      }`}
    >
      {on ? <Check size={15} /> : <Plus size={15} />} {on ? 'Đang theo dõi' : 'Theo dõi'}
    </button>
  )
}
