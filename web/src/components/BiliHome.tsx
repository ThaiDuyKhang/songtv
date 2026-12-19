import { getFollows } from '../lib/follows'
import { useEffect, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles, TvMinimalPlay, Users } from 'lucide-react'
import { isBridgeConfigured } from '../lib/bili'
import { biliApi, cardTarget, type BiliCard, type BiliTarget, type BiliUser, type HomeRow } from '../lib/biliVideo'
import { BiliVideoCard } from './BiliCards'
import { BiliVideoPlayer } from './BiliVideoPlayer'
import { BiliLogin } from './BiliLogin'
import { arrange, useLayout } from '../lib/layout'

/** Một hàng video cuộn ngang, có nút cuộn trái/phải trên máy tính. */
function Strip({ title, icon, items, onOpen }: { title: string; icon?: React.ReactNode; items: BiliCard[]; onOpen: (c: BiliCard) => void }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const scroll = (dir: number) => el?.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  return (
    <div className="mb-6">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-title text-[15px] font-semibold text-chalk-100">
          {icon}
          {title}
        </h3>
        <div className="hidden gap-1 sm:flex">
          <button onClick={() => scroll(-1)} aria-label="Cuộn trái" className="rounded-full bg-white/[0.06] p-1.5 text-chalk-300 hover:bg-white/[0.12]">
            <ChevronLeft size={15} />
          </button>
          <button onClick={() => scroll(1)} aria-label="Cuộn phải" className="rounded-full bg-white/[0.06] p-1.5 text-chalk-300 hover:bg-white/[0.12]">
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      <div ref={setEl} className="no-scrollbar -mx-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto px-1 pb-2">
        {items.map((it) => (
          <div key={`${it.kind}:${it.id}`} className="w-[170px] shrink-0 snap-start sm:w-[210px]">
            <BiliVideoCard item={it} onOpen={() => onOpen(it)} />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Khối Bilibili trên trang chủ: mới từ kênh theo dõi (khi đã đăng nhập), đề xuất, anime, phim, theo chủ đề.
 * Bấm video là phát ngay tại trang chủ. Chưa có cầu nối thì không hiện gì.
 */
export function BiliHome({ onOpenBili }: { onOpenBili: () => void }) {
  const [rows, setRows] = useState<HomeRow[]>([])
  const [feed, setFeed] = useState<BiliCard[]>([])
  const [user, setUser] = useState<BiliUser | null>(null)
  const [target, setTarget] = useState<BiliTarget | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [failed, setFailed] = useState(false)
  const enabled = isBridgeConfigured()
  useLayout()

  useEffect(() => {
    if (!enabled) return
    let alive = true
    biliApi
      .home()
      .then((r) => alive && setRows(r.rows.filter((x) => x.items.length)))
      .catch(() => alive && setFailed(true))
    biliApi
      .me('tv')
      .then((r) => {
        if (!alive) return
        if (r.login) setUser(r.user || null)
        // kênh theo dõi trên tài khoản Bilibili + kênh theo dõi trong app
        const mids = getFollows().map((f) => f.id)
        if (!r.login && !mids.length) return
        return biliApi.feed(1, false, mids).then((f) => alive && setFeed(f.items.slice(0, 20)))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [enabled])

  if (!enabled || (failed && !feed.length)) return null
  const open = (c: BiliCard) => setTarget(cardTarget(c))

  return (
    <section className="section-wrap pt-0">
      <div className="container-fluid">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 fs-heading font-title font-bold text-chalk-100">
              <TvMinimalPlay size={18} className="text-gold-500" /> Bilibili
            </h2>
            <p className="fs-small mt-1 text-chalk-400">Video, phim, anime có phụ đề tiếng Việt từ bilibili.tv</p>
          </div>
          <button onClick={onOpenBili} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-gold-400 hover:text-gold-300">
            Mở Bilibili <ArrowRight size={14} />
          </button>
        </div>
        {!rows.length && !feed.length && (
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="aspect-video w-[210px] shrink-0 animate-pulse rounded-xl bg-white/[0.05]" />
            ))}
          </div>
        )}
        {arrange('bili', [{ key: 'feed', title: 'Mới từ kênh bạn theo dõi', items: feed }, ...rows], (r) => r.key)
          .filter((r) => r.items.length)
          .map((r) => (
            <Strip
              key={r.key}
              title={r.title}
              icon={
                r.key === 'feed' ? <Users size={15} className="text-gold-500" /> : r.key === 'recommend' ? <Sparkles size={15} className="text-gold-500" /> : undefined
              }
              items={r.items}
              onOpen={open}
            />
          ))}
      </div>
      {target && (
        <BiliVideoPlayer
          key={`${target.kind}:${target.id}:${target.ep || ''}:${user?.id || ''}`}
          target={target}
          onClose={() => setTarget(null)}
          onLogin={() => setLoginOpen(true)}
          onChannel={() => {
            setTarget(null)
            onOpenBili()
          }}
        />
      )}
      {loginOpen && <BiliLogin site="tv" onClose={() => setLoginOpen(false)} onDone={(u) => setUser(u)} />}
    </section>
  )
}
