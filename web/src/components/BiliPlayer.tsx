import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ExternalLink, Maximize, Minimize, Pause, Play, RefreshCw, Volume2, VolumeX } from 'lucide-react'
import { resolvePlay, type BiliRoom, type PlayLine } from '../lib/bili'

/** Trình phát riêng cho phòng live Bilibili: thử lần lượt các luồng HLS/FLV. */
export function BiliPlayer({ room, onClose }: { room: BiliRoom; onClose: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'dead'>('loading')
  const [lines, setLines] = useState<PlayLine[]>([])
  const [idx, setIdx] = useState(0)
  const [muted, setMuted] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [full, setFull] = useState(false)
  const [round, setRound] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    setIdx(0)
    resolvePlay(room.id)
      .then((ls) => {
        if (cancelled) return
        setLines(ls)
        if (!ls.length) setState('dead')
      })
      .catch(() => !cancelled && setState('dead'))
    return () => {
      cancelled = true
    }
  }, [room.id, round])

  useEffect(() => {
    if (!lines.length) return
    const line = lines[Math.min(idx, lines.length - 1)]
    if (!line) return
    const stage = stageRef.current
    if (!stage) return
    stage.innerHTML = ''
    setState('loading')

    const video = document.createElement('video')
    video.playsInline = true
    video.autoplay = true
    video.muted = muted
    video.controls = false
    video.className = 'absolute inset-0 h-full w-full bg-black object-contain'
    // Khi xem từ tên miền khác, một số máy chủ của Bilibili từ chối nếu có referer lạ
    video.setAttribute('referrerpolicy', 'no-referrer')
    stage.appendChild(video)
    videoRef.current = video

    let hls: { destroy: () => void } | null = null
    let cancelled = false
    const fail = () => {
      if (cancelled) return
      setState('dead')
      if (idx + 1 < lines.length) setIdx(idx + 1)
    }
    const timer = window.setTimeout(fail, 14000)

    const ok = () => {
      window.clearTimeout(timer)
      setState('ok')
      setPlaying(true)
    }
    video.addEventListener('playing', ok)
    video.addEventListener('pause', () => setPlaying(false))
    video.addEventListener('play', () => setPlaying(true))
    video.addEventListener('error', fail)

    const isFlv = /\.flv(\?|$)/i.test(line.url)
    if (isFlv) {
      window.clearTimeout(timer)
      setState('dead')
      if (idx + 1 < lines.length) setIdx(idx + 1)
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = line.url
      video.play().catch(() => undefined)
    } else {
      import('hls.js')
        .then((mod) => {
          if (cancelled || !mod.default.isSupported()) {
            video.src = line.url
            video.play().catch(() => undefined)
            return
          }
          const h = new mod.default({ enableWorker: true, manifestLoadingTimeOut: 10000, manifestLoadingMaxRetry: 2 })
          hls = h
          h.loadSource(line.url)
          h.attachMedia(video)
          h.on(mod.default.Events.MANIFEST_PARSED, () => video.play().catch(() => undefined))
          h.on(mod.default.Events.ERROR, (_e, d) => {
            if (d?.fatal) fail()
          })
        })
        .catch(fail)
    }

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      try {
        hls?.destroy()
      } catch {
        /* bỏ qua */
      }
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, idx])

  const toggle = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) v.play().catch(() => undefined)
    else v.pause()
  }

  const toggleFull = async () => {
    try {
      if (!document.fullscreenElement) {
        await boxRef.current?.requestFullscreen()
        setFull(true)
      } else {
        await document.exitFullscreen()
        setFull(false)
      }
    } catch {
      /* trình duyệt chặn */
    }
  }

  return (
    <div ref={boxRef} className="fixed inset-0 z-50 flex flex-col bg-ink-950">
      <div className="relative flex min-h-0 flex-1 flex-col bg-black">
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-black/85 to-transparent p-3 sm:p-4">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-chalk-100 backdrop-blur transition hover:bg-white/20"
          >
            <ChevronLeft size={16} /> Thoát
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-chalk-100">{room.title}</p>
            <p className="truncate font-mono text-[10.5px] uppercase tracking-wider text-chalk-400">
              Bilibili live · {room.uname} {room.area ? `· ${room.area}` : ''}
            </p>
          </div>
          <a
            href={`https://live.bilibili.com/${room.id}`}
            target="_blank"
            rel="noreferrer"
            className="ml-auto flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-chalk-100 hover:bg-white/20"
          >
            <ExternalLink size={14} /> Mở trên Bilibili
          </a>
        </div>

        <div ref={stageRef} className="relative h-full w-full flex-1 overflow-hidden bg-black" onClick={toggle} />

        {state !== 'ok' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {state === 'loading' && (
              <>
                <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-gold-500" />
                <p className="text-sm text-chalk-200">Đang lấy luồng từ Bilibili…</p>
              </>
            )}
            {state === 'dead' && (
              <>
                <p className="text-sm text-chalk-200">
                  Phòng này chưa mở luồng hoặc Bilibili chặn theo vùng mạng của bạn.
                </p>
                <div className="pointer-events-auto flex gap-2">
                  <button
                    onClick={() => {
                      setLines([])
                      setRound((r) => r + 1)
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 text-sm font-semibold text-ink-950"
                  >
                    <RefreshCw size={15} /> Lấy lại luồng
                  </button>
                  <a
                    href={`https://live.bilibili.com/${room.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-chalk-100"
                  >
                    <ExternalLink size={15} /> Xem trên Bilibili
                  </a>
                </div>
              </>
            )}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-3 bg-gradient-to-t from-black/90 to-transparent p-3 sm:p-4">
          <button onClick={toggle} className="rounded-full bg-white/10 p-2.5 text-chalk-100 hover:bg-white/20">
            {playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
          </button>
          <button
            onClick={() => {
              setMuted((m) => !m)
              if (videoRef.current) videoRef.current.muted = !muted
            }}
            className="rounded-full p-2 text-chalk-100 hover:bg-white/10"
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          {lines.length > 1 && (
            <select
              value={idx}
              onChange={(e) => setIdx(Number(e.target.value))}
              className="max-w-[50vw] rounded-lg border border-white/15 bg-ink-900/80 px-2 py-1.5 font-mono text-[11px] text-chalk-200 outline-none"
            >
              {lines.map((l, i) => (
                <option key={l.url.slice(0, 40) + i} value={i}>
                  Luồng {i + 1} · {l.label}
                </option>
              ))}
            </select>
          )}
          <button onClick={toggleFull} className="ml-auto rounded-full p-2 text-chalk-100 hover:bg-white/10">
            {full ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </div>
    </div>
  )
}
