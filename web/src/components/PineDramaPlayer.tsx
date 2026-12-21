import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import { ChevronLeft, Loader2, RefreshCw, SkipForward } from 'lucide-react'
import { fmtViews, getPdResume, pdApi, savePdResume, type PdItem } from '../lib/pinedrama'

/**
 * Trình phát phim ngắn PineDrama: video dọc, danh sách tập, tự sang tập kế tiếp, nhớ tập + vị trí đang xem
 * (đồng bộ theo tài khoản). Luồng phát đi qua cầu nối (/pd/play → /pd/stream đã ký).
 */
export function PineDramaPlayer({ seed, onClose }: { seed: PdItem; onClose: () => void }) {
  const [info, setInfo] = useState<PdItem>(seed)
  const saved = getPdResume()[seed.id]
  const [ep, setEp] = useState(saved?.ep || 1)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const [round, setRound] = useState(0)
  const [showDesc, setShowDesc] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const startAt = useRef(saved && saved.ep === (saved?.ep || 1) ? saved.p : 0)
  const total = info.episodes || seed.episodes || 0
  // tập đang xem được (link miễn phí); chưa có thông tin thì coi như tất cả
  const avail = info.freeEps
  const noFree = !!avail && avail.length === 0

  // khoá cuộn trang phía sau
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // chi tiết (số tập, mô tả)
  useEffect(() => {
    let alive = true
    pdApi
      .detail(seed.id)
      .then((d) => alive && setInfo((cur) => ({ ...cur, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '' && v !== 0)) })))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [seed.id])

  // nạp tập
  useEffect(() => {
    const v = video.current
    if (!v || noFree) return
    setErr('')
    setLoading(true)
    const url = pdApi.playUrl(seed.id, ep)
    let hls: Hls | null = null
    const onMeta = () => {
      setLoading(false)
      if (startAt.current > 3 && startAt.current < (v.duration || 1e9) - 3) v.currentTime = startAt.current
      startAt.current = 0
      v.play().catch(() => undefined)
    }
    v.addEventListener('loadedmetadata', onMeta)
    const fail = (m: string) => {
      setLoading(false)
      setErr(m)
    }
    const direct = () => {
      v.src = url
      v.onerror = () => fail('Không phát được tập này — nguồn đang bận hoặc tập đã bị gỡ.')
    }
    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 30 })
      hls.on(Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return
        // không phải HLS (mp4) → phát thẳng; lỗi khác → báo
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR && d.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR) {
          hls?.destroy()
          hls = null
          direct()
        } else if (d.response?.code === 404) fail('Tập này chưa có link xem miễn phí — thử tập khác hoặc quay lại sau vài giờ.')
        else fail('Không phát được tập này — nguồn đang bận hoặc tập đã bị gỡ.')
      })
      hls.loadSource(url)
      hls.attachMedia(v)
    } else direct() // Safari / iPhone: HLS gốc
    return () => {
      v.removeEventListener('loadedmetadata', onMeta)
      v.onerror = null
      hls?.destroy()
      v.removeAttribute('src')
      v.load()
    }
  }, [seed.id, ep, round, noFree])

  // lưu tập + vị trí mỗi 5 giây và khi dừng
  useEffect(() => {
    const v = video.current
    if (!v) return
    const store = () =>
      savePdResume({ id: seed.id, title: info.title || seed.title, cover: info.cover || seed.cover, episodes: total, ep, p: Math.floor(v.currentTime || 0) })
    const t = window.setInterval(() => !v.paused && store(), 5000)
    v.addEventListener('pause', store)
    return () => {
      window.clearInterval(t)
      v.removeEventListener('pause', store)
      store()
    }
  }, [seed.id, ep, info.title, info.cover, total, seed.title, seed.cover])

  const nextEp = avail ? avail.find((n) => n > ep) : total && ep < total ? ep + 1 : undefined
  const next = () => nextEp && setEp(nextEp)
  useEffect(() => {
    // tập đã lưu không còn link → nhảy tới tập xem được đầu tiên
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (avail?.length && !avail.includes(ep)) setEp(avail[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avail])

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-ink-950 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/[0.06] bg-ink-950/90 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur sm:px-4">
        <button onClick={onClose} className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-sm text-chalk-100 hover:bg-white/15">
          <ChevronLeft size={16} /> Thoát
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-chalk-100">{info.title || seed.title}</p>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-chalk-400">
            Phim ngắn · tập {ep}
            {total ? `/${total}` : ''}
          </p>
        </div>
        {!!nextEp && (
          <button onClick={next} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-chalk-100 hover:bg-white/20">
            <SkipForward size={14} /> Tập {nextEp}
          </button>
        )}
      </div>

      <div className="mx-auto grid w-full max-w-[1100px] gap-5 px-3 py-4 sm:px-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="relative mx-auto aspect-[9/16] max-h-[78dvh] w-full max-w-[440px] overflow-hidden rounded-2xl bg-black">
          <video ref={video} controls playsInline className="h-full w-full bg-black object-contain" poster={info.cover || seed.cover} onEnded={next} />
          {noFree && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 p-6 text-center text-sm text-chalk-200">
              <p className="font-semibold text-chalk-100">Phim này hiện chưa có tập xem miễn phí</p>
              <p className="text-[12.5px] text-chalk-300">Danh mục tự làm mới mỗi 2 giờ. Xem các phim có nhãn MIỄN PHÍ trong tab “Xem miễn phí”.</p>
            </div>
          )}
          {loading && !err && !noFree && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Loader2 size={34} className="animate-spin text-gold-500" />
            </div>
          )}
          {err && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center text-sm text-chalk-200">
              {err}
              <button onClick={() => setRound((r) => r + 1)} className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 font-semibold hover:bg-white/20">
                <RefreshCw size={15} /> Thử lại
              </button>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h1 className="font-title text-[22px] font-bold leading-tight text-chalk-100">{info.title || seed.title}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px]">
            {total > 0 && <span className="rounded-full bg-white/[0.08] px-2.5 py-1 text-chalk-200">{total} tập</span>}
            {info.views > 0 && <span className="rounded-full bg-white/[0.08] px-2.5 py-1 text-chalk-200">{fmtViews(info.views)} lượt xem</span>}
            {(info.tags.length ? info.tags : String(info.categories || '').split(','))
              .map((t) => String(t).trim())
              .filter(Boolean)
              .slice(0, 4)
              .map((t) => (
                <span key={t} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-chalk-300">
                  {t}
                </span>
              ))}
          </div>
          {info.desc && (
            <button onClick={() => setShowDesc((v) => !v)} className={`mt-3 block text-left text-[13px] leading-relaxed text-chalk-300 ${showDesc ? '' : 'line-clamp-3'}`}>
              {info.desc}
            </button>
          )}
          <p className="mb-2 mt-5 text-[13px] font-semibold text-chalk-200">Danh sách tập</p>
          {total > 0 ? (
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-6 xl:grid-cols-8">
              {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  onClick={() => setEp(n)}
                  disabled={!!avail && !avail.includes(n)}
                  title={avail && !avail.includes(n) ? 'Chưa có link xem miễn phí' : undefined}
                  className={`rounded-lg py-2 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:bg-white/[0.02] disabled:text-chalk-600 ${
                    n === ep ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200 hover:bg-white/[0.12]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-chalk-500">Đang tải danh sách tập…</p>
          )}
          <p className="mt-5 text-[11.5px] leading-relaxed text-chalk-500">Nguồn: PineDrama (TikTok). Chỉ các tập sáng màu đang có link xem miễn phí; danh sách tự làm mới mỗi vài giờ.</p>
        </div>
      </div>
    </div>
  )
}
