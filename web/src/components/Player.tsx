import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ExternalLink,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { Channel } from '../lib/types'
import { catLabel } from '../lib/types'
import { ChannelLogo } from './ChannelCard'
import { sortStreams } from '../lib/catalog'
import { clearHealth, markFail, markOk } from '../lib/health'
import { pushRecent } from '../lib/store'

type Status = 'loading' | 'ok' | 'dead'

/** Số nguồn thử song song cùng lúc. 3 là đủ nhanh mà không nghẽo băng thông. */
const RACE = 3
/** Mỗi nguồn được chờ tối đa bao lâu trước khi coi là chết. */
const PER_SOURCE_MS = 11000

type HlsLike = { destroy: () => void; startLoad: () => void; recoverMediaError: () => void }

type Cand = {
  url: string
  video: HTMLVideoElement
  hls: HlsLike | null
  timer: number
  settled: boolean
}

export function Player({
  channel,
  onClose,
  onSelect,
  related = [],
}: {
  channel: Channel
  onClose: () => void
  onSelect: (ch: Channel) => void
  related?: Channel[]
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  /** Video đang thắng cuộc — mọi nút điều khiển bám vào đây. */
  const winner = useRef<HTMLVideoElement | null>(null)

  const [srcIdx, setSrcIdx] = useState(0)
  const [tried, setTried] = useState(0)
  const [status, setStatus] = useState<Status>('loading')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.9)
  const [full, setFull] = useState(false)
  // Điện thoại xoay ngang (màn hình thấp): ẩn danh sách kênh để video đủ chỗ, bấm nút danh sách để mở
  const [showPanel, setShowPanel] = useState(() => typeof window === 'undefined' || window.innerHeight >= 520)
  const [round, setRound] = useState(0)
  /** Nguồn người dùng tự chọn (chỉ phát đúng nguồn đó); null = tự dò nguồn chạy được. */
  const [pick, setPick] = useState<number | null>(null)

  // Thứ tự nguồn cố định trong lúc xem kênh (không xếp lại giữa chừng làm lệch số thứ tự)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sources = useMemo(() => sortStreams(channel), [channel.id])
  const current = sources[Math.min(srcIdx, Math.max(sources.length - 1, 0))]

  useEffect(() => {
    setSrcIdx(0)
    setTried(0)
    setStatus('loading')
    setPlaying(false)
    setPick(null)
    pushRecent(channel)
  }, [channel.id])

  /** Khởi động lại từ nguồn thứ `from` (chạy song song RACE nguồn một lượt). */
  const runRace = useCallback(
    (from: number, size: number = RACE) => {
      const stage = stageRef.current
      if (!stage) return () => undefined
      stage.innerHTML = ''
      winner.current = null

      let cancelled = false
      let finished = false
      const cands: Cand[] = []

      const kill = (c: Cand) => {
        if (c.settled) return
        c.settled = true
        window.clearTimeout(c.timer)
        try {
          c.hls?.destroy()
        } catch {
          /* bỏ qua */
        }
        c.hls = null
        try {
          c.video.pause()
          c.video.removeAttribute('src')
          c.video.load()
        } catch {
          /* bỏ qua */
        }
        c.video.remove()
      }

      const win = (c: Cand) => {
        if (finished || cancelled) return
        finished = true
        // nguồn đã chạy: huỷ hạn chờ của nó (trước đây hạn chờ này gỡ mất video sau ~11 giây)
        window.clearTimeout(c.timer)
        cands.forEach((o) => o !== c && kill(o))
        c.video.className = 'h-full w-full bg-black object-contain'
        winner.current = c.video
        markOk(c.url)
        setSrcIdx(sources.findIndex((s) => s.u === c.url))
        setTried(Math.min(from + size, sources.length))
        setStatus('ok')
        return
      }

      const nextBatch = () => {
        if (finished || cancelled) return
        const start = from
        if (start >= sources.length) {
          setStatus('dead')
          return
        }
        // dọn lô hiện tại rồi chạy lô kế tiếp
        cands.splice(0).forEach(kill)
        build(start)
      }

      const build = (start: number) => {
        const batch = sources.slice(start, start + size)
        if (!batch.length) {
          setStatus('dead')
          return
        }
        setTried(start + 1)

        let pending = batch.length

        batch.forEach((s) => {
          const video = document.createElement('video')
          video.playsInline = true
          video.autoplay = true
          video.controls = false
          video.preload = 'auto'
          video.className = 'absolute inset-0 h-full w-full bg-black object-contain opacity-0'
          stage.appendChild(video)

          const cand: Cand = { url: s.u, video, hls: null, timer: 0, settled: false }
          cands.push(cand)

          // Nguồn đang phát bị lỗi giữa chừng → nối lại chính nó vài lần, không bỏ nguồn
          let recovers = 0
          const recover = () => {
            recovers += 1
            if (recovers > 4) {
              kill(cand)
              setPlaying(false)
              setStatus('dead')
              return
            }
            window.setTimeout(() => {
              if (cand.settled || cancelled) return
              if (cand.hls) {
                cand.hls.recoverMediaError()
                cand.hls.startLoad()
              } else {
                video.src = s.u
                video.load()
              }
              video.play().catch(() => undefined)
            }, 1000 * recovers)
          }

          // Đang phát mà đứng hình quá lâu (Safari/Chrome iOS hay đứng im thay vì báo lỗi) → nối lại
          let stallTimer = 0
          video.addEventListener('playing', () => {
            recovers = 0
            window.clearTimeout(stallTimer)
          })
          video.addEventListener('waiting', () => {
            if (!finished || winner.current !== video) return
            window.clearTimeout(stallTimer)
            stallTimer = window.setTimeout(() => {
              if (!cand.settled && winner.current === video && video.readyState < 3) recover()
            }, 15000)
          })

          const fail = () => {
            if (cand.settled) return
            if (finished && winner.current === video) {
              recover()
              return
            }
            markFail(s.u)
            kill(cand)
            pending -= 1
            if (!finished && pending <= 0) nextBatch()
          }

          const ready = () => {
            if (cand.settled) return
            cand.video.classList.remove('opacity-0')
            cand.video.addEventListener('pause', () => setPlaying(false))
            cand.video.addEventListener('play', () => setPlaying(true))
            setPlaying(!cand.video.paused)
            win(cand)
          }

          video.addEventListener('playing', ready)
          video.addEventListener('loadeddata', () => {
            // đã có hình: thử phát, nếu trình duyệt chặn tiếng thì tắt tiếng cho chạy
            video
              .play()
              .then(ready)
              .catch(() => {
                video.muted = true
                setMuted(true)
                video.play().then(ready).catch(fail)
              })
          })
          video.addEventListener('error', fail)

          cand.timer = window.setTimeout(fail, PER_SOURCE_MS)

          const isHls = /\.m3u8(\?|$)/i.test(s.u) || !/\.(mp4|ts|webm|mkv|flv)(\?|$)/i.test(s.u)
          video.muted = muted
          video.volume = volume

          if (isHls && !video.canPlayType('application/vnd.apple.mpegurl')) {
            import('hls.js')
              .then((mod) => {
                if (cand.settled || cancelled) return
                if (!mod.default.isSupported()) {
                  video.src = s.u
                  video.play().catch(() => undefined)
                  return
                }
                const hls = new mod.default({
                  enableWorker: true,
                  lowLatencyMode: false,
                  manifestLoadingTimeOut: 9000,
                  manifestLoadingMaxRetry: 1,
                  fragLoadingMaxRetry: 2,
                  maxBufferLength: 24,
                })
                cand.hls = hls
                hls.loadSource(s.u)
                hls.attachMedia(video)
                hls.on(mod.default.Events.MANIFEST_PARSED, () => {
                  video.play().catch(() => undefined)
                })
                hls.on(mod.default.Events.ERROR, (_e, data) => {
                  if (data?.fatal) fail()
                })

              })
              .catch(fail)
          } else {
            video.src = s.u
            video.play().catch(() => undefined)
          }
        })
      }

      build(from)

      return () => {
        cancelled = true
        cands.forEach(kill)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [channel.id, round],
  )

  useEffect(() => {
    // tự chọn nguồn → chỉ phát đúng nguồn đó; không thì dò từ nguồn đầu
    const cleanup = pick !== null ? runRace(pick, 1) : runRace(0)
    return () => cleanup?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runRace])

  // Đồng bộ âm lượng cho video đang thắng
  useEffect(() => {
    const v = winner.current
    if (!v) return
    v.muted = muted
    v.volume = volume
  }, [muted, volume, status])

  const togglePlay = () => {
    const v = winner.current
    if (!v) return
    if (v.paused) {
      v.play()
        .then(() => setPlaying(true))
        .catch(() => undefined)
    } else {
      v.pause()
      setPlaying(false)
    }
  }

  const toggleFull = async () => {
    const v = winner.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    const box = boxRef.current
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return
      }
      if (box?.requestFullscreen && document.fullscreenEnabled) {
        await box.requestFullscreen()
        // Android: xoay ngang theo video (truyền hình là video ngang), như trình phát của app
        const landscape = !v || !v.videoWidth || v.videoWidth >= v.videoHeight
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
        if (landscape && o?.lock) await o.lock('landscape').catch(() => undefined)
        return
      }
      // iPhone (Safari / Chrome đều dùng WebKit): chỉ cho phóng to thẻ video — mở trình phát toàn màn hình của iOS, tự xoay ngang
      v?.webkitEnterFullscreen?.()
    } catch {
      v?.webkitEnterFullscreen?.()
    }
  }

  // thoát toàn màn hình (nút Back, vuốt…) → trả xoay màn hình về bình thường
  useEffect(() => {
    const onFs = () => {
      const on = !!document.fullscreenElement
      setFull(on)
      if (!on) {
        try {
          screen.orientation?.unlock?.()
        } catch {
          /* không hỗ trợ */
        }
      }
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) return
        onClose()
      }
      if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      }
      if (e.key.toLowerCase() === 'f') toggleFull()
      if (e.key.toLowerCase() === 'm') setMuted((m) => !m)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  const pip = async () => {
    try {
      await winner.current?.requestPictureInPicture()
    } catch {
      /* không hỗ trợ */
    }
  }

  const statusText =
    status === 'loading'
      ? `Đang dò nguồn ${Math.min(tried, sources.length)}/${sources.length}…`
      : status === 'dead'
        ? `Không nguồn nào phát được (đã thử ${sources.length} nguồn)`
        : ''

  return (
    <div ref={boxRef} className="fixed inset-0 z-50 flex flex-col bg-ink-950 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] lg:flex-row">
      <div className="relative flex min-h-0 flex-1 flex-col bg-black">
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-black/85 to-transparent p-3 sm:p-4">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-chalk-100 backdrop-blur transition hover:bg-white/20"
          >
            <ChevronLeft size={16} /> Thoát
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-chalk-100">{channel.n}</p>
            <p className="truncate font-mono text-[10.5px] uppercase tracking-wider text-chalk-400">
              {channel.c === 'CUS' ? 'Nguồn của bạn' : catLabel(channel.g[0]) || channel.c}
              {current?.q ? ` · ${current.q}` : ''}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={() => setShowPanel((s) => !s)}
              className="rounded-full bg-white/10 p-2 text-chalk-100 transition hover:bg-white/20 lg:hidden"
              aria-label="Danh sách kênh"
            >
              <ListVideo size={16} />
            </button>
          </div>
        </div>

        {/* Khung phát: các video được gắn động vào đây, nguồn nào chạy trước hiện trước */}
        <div ref={stageRef} className="relative h-full w-full flex-1 overflow-hidden bg-black" onClick={togglePlay} />

        {status !== 'ok' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {status !== 'dead' && (
              <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-gold-500" />
            )}
            <p className="max-w-md text-sm text-chalk-200">{statusText}</p>
            {status === 'dead' && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
                <button
                  onClick={() => {
                    clearHealth(sources.map((s) => s.u))
                    setRound((r) => r + 1)
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 text-sm font-semibold text-ink-950"
                >
                  <RotateCcw size={15} /> Thử lại
                </button>
                {channel.w && (
                  <a
                    href={channel.w}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-chalk-100"
                  >
                    <ExternalLink size={15} /> Trang chủ kênh
                  </a>
                )}
                <p className="w-full text-xs text-chalk-400">
                  Kênh này chặn phát trong trình duyệt — mở app Android sẽ xem được.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 sm:p-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <button onClick={togglePlay} className="shrink-0 rounded-full bg-white/10 p-2.5 text-chalk-100 hover:bg-white/20">
              {playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
            </button>
            <button onClick={() => setMuted((m) => !m)} className="shrink-0 rounded-full p-2 text-chalk-100 hover:bg-white/10">
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value))
                setMuted(Number(e.target.value) === 0)
              }}
              className="hidden h-1 w-24 cursor-pointer appearance-none rounded-full bg-white/20 accent-gold-500 sm:block"
            />
            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-red-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-red-400 ring-1 ring-red-500/30">
              <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-red-500" /> Live
            </span>

            {sources.length > 1 && (
              <select
                value={srcIdx}
                onChange={(e) => {
                  const i = Number(e.target.value)
                  setSrcIdx(i)
                  setPick(i)
                  setStatus('loading')
                  setRound((r) => r + 1)
                }}
                className="ml-auto min-w-0 max-w-[220px] flex-1 truncate rounded-lg border border-white/15 bg-ink-900/80 px-2 py-1.5 font-mono text-[11px] text-chalk-200 outline-none sm:flex-none"
              >
                {sources.map((s, i) => (
                  <option key={s.u + i} value={i}>
                    Nguồn {i + 1}
                    {s.q ? ` · ${s.q}` : ''}
                  </option>
                ))}
              </select>
            )}

            <button onClick={pip} className={`shrink-0 rounded-full p-2 text-chalk-100 hover:bg-white/10 ${sources.length > 1 ? '' : 'ml-auto'}`}>
              <PictureInPicture2 size={18} />
            </button>
            <button onClick={toggleFull} className="shrink-0 rounded-full p-2 text-chalk-100 hover:bg-white/10">
              {full ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
          {status === 'dead' && (
            <p className="mt-2 text-[11px] text-chalk-400">Đã thử hết {sources.length} nguồn của kênh này.</p>
          )}
        </div>
      </div>

      {showPanel && (
        <aside className="max-h-[45vh] w-full shrink-0 overflow-y-auto border-t border-white/10 bg-ink-900 p-4 lg:max-h-none lg:w-[340px] lg:border-l lg:border-t-0">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-title text-sm font-semibold text-chalk-100">Kênh cùng nhóm</h3>
            <button onClick={onClose} className="rounded-full p-1 text-chalk-400 hover:text-chalk-100 lg:hidden">
              <X size={18} />
            </button>
          </div>
          <div className="space-y-1.5">
            {related.slice(0, 24).map((ch) => (
              <button
                key={ch.id}
                onClick={() => onSelect(ch)}
                className={`flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-white/5 ${
                  ch.id === channel.id ? 'bg-gold-500/10 ring-1 ring-gold-500/30' : ''
                }`}
              >
                <div className="h-11 w-16 shrink-0">
                  <ChannelLogo ch={ch} />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-chalk-100">{ch.n}</span>
                  <span className="block truncate font-mono text-[10px] uppercase tracking-wide text-chalk-400">
                    {catLabel(ch.g[0]) || ch.c}
                  </span>
                </span>
              </button>
            ))}
            {!related.length && <p className="text-xs text-chalk-400">Chưa có kênh liên quan.</p>}
          </div>
        </aside>
      )}
    </div>
  )
}
