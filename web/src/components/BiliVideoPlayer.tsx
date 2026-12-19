import { toggleBiliFav, useBiliFavs } from '../lib/biliFav'
import { getResume, resumeKey, saveResume } from '../lib/resume'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ExternalLink, Heart, ListVideo, Loader2, Lock, LogIn, RefreshCw, Stethoscope, UserRound } from 'lucide-react'
import {
  BiliError,
  biliApi,
  diagUrl,
  mpdUrl,
  playParams,
  streamUrl,
  type BiliDetail,
  type BiliPlay,
  type BiliSite,
  type BiliTarget,
} from '../lib/biliVideo'

type DashPlayer = import('dashjs').MediaPlayerClass
type Level = { id: string; label: string; height: number }

/** Trình phát video Bilibili (bilibili.tv + bilibili.com): DASH qua dash.js, dự phòng MP4. */
export function BiliVideoPlayer({
  target,
  onClose,
  onLogin,
  onChannel,
}: {
  target: BiliTarget
  onClose: () => void
  onLogin: (site: BiliSite) => void
  onChannel: (site: BiliSite, mid: string, name: string) => void
}) {
  const site = target.site
  const videoRef = useRef<HTMLVideoElement>(null)
  const dashRef = useRef<DashPlayer | null>(null)
  const [detail, setDetail] = useState<BiliDetail | null>(null)
  const [partId, setPartId] = useState('')
  const [play, setPlay] = useState<BiliPlay | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const [error, setError] = useState<{ msg: string; login?: boolean; diag?: boolean } | null>(null)
  const [useMp4, setUseMp4] = useState(false)
  const [levels, setLevels] = useState<Level[]>([])
  const [quality, setQuality] = useState('auto')
  const [round, setRound] = useState(0)
  const [showDesc, setShowDesc] = useState(false)
  const favs = useBiliFavs()

  // khoá cuộn trang phía sau khi trình phát đang mở
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // 1) Thông tin video + danh sách phần/tập
  useEffect(() => {
    let alive = true
    biliApi
      .detail(target)
      .then((d) => {
        if (!alive) return
        // cầu nối không lấy được thông tin (tiêu đề "Video <số>", không ảnh, không kênh) → dùng từ thẻ vừa bấm
        if (/^Video \d+$/.test(d.title) && target.title) {
          const t = target.title
          d = { ...d, title: t, parts: d.parts.map((p) => (/^Video \d+$/.test(p.title) ? { ...p, title: t } : p)) }
        }
        if (!d.cover && target.cover) d = { ...d, cover: target.cover }
        if (!d.author?.name && target.author)
          d = { ...d, author: { id: d.author?.id || target.authorId || '', name: target.author, face: d.author?.face || '' } }
        setDetail(d)
        setPartId(d.current || d.parts[0]?.id || '')
      })
      .catch((e: unknown) => {
        if (!alive) return
        const be = e instanceof BiliError ? e : new BiliError(String(e))
        setError({ msg: be.message, login: be.needLogin })
        setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [target])

  // Nhớ vị trí đang xem (đồng bộ qua tài khoản SóngTV, dùng chung với app): mở lại thì xem tiếp
  useEffect(() => {
    const video = videoRef.current
    if (!video || !detail || !partId) return
    const key = resumeKey(detail.kind, detail.id, detail.kind === 'ogv' ? partId : '')
    const part = detail.parts.find((x) => x.id === partId)
    let restored = false
    let last = 0
    const meta = () => ({
      title: detail.kind === 'ogv' && part?.title ? `${detail.title} · ${part.title}` : detail.title,
      cover: part?.cover || detail.cover,
      author: detail.author.name,
      kind: detail.kind,
      id: detail.id,
      ep: detail.kind === 'ogv' ? partId : '',
    })
    const store = () => {
      if (!restored || !video.duration || !isFinite(video.duration)) return
      saveResume(key, { ...meta(), p: video.currentTime * 1000, d: video.duration * 1000 })
    }
    const onMeta = () => {
      if (restored) return
      restored = true
      const r = getResume(key)
      if (r && r.p > 0 && (!video.duration || r.p / 1000 < video.duration - 30)) video.currentTime = r.p / 1000
    }
    const onTime = () => {
      const now = Date.now()
      if (now - last > 5000) {
        last = now
        store()
      }
    }
    video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('pause', store)
    if (video.readyState >= 1) onMeta()
    return () => {
      store()
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('pause', store)
    }
  }, [detail, partId, round, useMp4])

  // 2) Lấy luồng phát rồi gắn vào thẻ video
  useEffect(() => {
    if (!detail || !partId) return
    const video = videoRef.current
    if (!video) return
    let alive = true
    let dash: DashPlayer | null = null
    const params = playParams(detail, partId)

    const fail = (msg: string, login = false, diag = false) => {
      if (!alive) return
      window.clearTimeout(slowTimer)
      setError({ msg, login, diag })
      setStatus('error')
    }
    // Quá 35 giây chưa ra hình → báo lỗi kèm trang kiểm tra (thay vì quay vòng mãi)
    const slowTimer = window.setTimeout(() => {
      if (alive && video.readyState < 3) {
        fail('Video tải quá lâu. Có thể cầu nối/nginx đang chặn luồng video hoặc mạng chậm.', false, true)
      }
    }, 35000)

    const startPlayback = () => {
      video.play().catch(() => {
        // trình duyệt chặn tự phát có tiếng → tắt tiếng rồi phát
        video.muted = true
        video.play().catch(() => undefined)
      })
    }

    const run = async () => {
      let info: BiliPlay
      try {
        info = await biliApi.play(site, useMp4 ? { ...params, mp4: 1 } : params)
      } catch (e) {
        const be = e instanceof BiliError ? e : new BiliError(String(e))
        fail(be.message, be.needLogin)
        return
      }
      if (!alive) return
      setPlay(info)

      // MP4 (bilibili.com dự phòng)
      if (!info.video.length && info.mp4.length) {
        video.src = streamUrl(site, info.mp4[0].url)
        video.onerror = () => fail('Không phát được luồng MP4 này.', false, true)
        startPlayback()
        return
      }

      const { MediaPlayer } = await import('dashjs')
      if (!alive) return
      const p = MediaPlayer().create()
      dash = p
      dashRef.current = p
      p.updateSettings({
        debug: { logLevel: 1 },
        streaming: {
          abr: { autoSwitchBitrate: { video: true }, initialBitrate: { video: 2500 } },
          buffer: { fastSwitchEnabled: true },
          retryAttempts: { MPD: 1, MediaSegment: 2, InitializationSegment: 2, IndexSegment: 2 },
        },
      })
      // Gửi đoạn cần tải qua đường dẫn (?r=0-1023) thay vì header Range: nginx/aaPanel bật cache sẽ
      // nuốt mất header Range làm video quay vòng mãi; bỏ header còn đỡ một lượt hỏi CORS mỗi đoạn.
      p.addRequestInterceptor(async (req) => {
        const h = req.headers as Record<string, string> | undefined
        const range = h?.Range || h?.range
        if (h && range && req.url.includes('/stream?')) {
          req.url += `&r=${encodeURIComponent(range.replace(/^bytes=/, ''))}`
          delete h.Range
          delete h.range
        }
        return req
      })
      const events = MediaPlayer.events
      p.on(events.STREAM_INITIALIZED, () => {
        if (!alive) return
        const reps = p.getRepresentationsByType('video')
        const labelOf = new Map(info.video.map((v) => [v.id, v.label]))
        setLevels(
          reps
            .map((r) => ({ id: r.id, height: r.height, label: labelOf.get(r.id) || `${r.height}P` }))
            .sort((a, b) => b.height - a.height),
        )
      })
      p.on(events.PLAYBACK_PLAYING, () => {
        if (!alive) return
        window.clearTimeout(slowTimer)
        setStatus('ok')
      })
      p.on(events.ERROR, (ev: unknown) => {
        if (!alive) return
        const detailMsg = (ev as { error?: { message?: string } })?.error?.message || ''
        if (site === 'cn' && !useMp4) {
          setUseMp4(true) // thử luồng MP4
          setStatus('loading')
          return
        }
        fail(`Không phát được video${detailMsg ? ` (${detailMsg})` : ''}.`, false, true)
      })
      // Safari trên iPhone (iOS 17.1+) chỉ có ManagedMediaSource — bắt buộc tắt AirPlay mới phát được
      video.disableRemotePlayback = true
      p.initialize(video, mpdUrl(site, params), false)
      startPlayback()
    }

    const onPlaying = () => {
      if (!alive) return
      window.clearTimeout(slowTimer)
      setStatus('ok')
    }
    video.addEventListener('playing', onPlaying)
    run()

    return () => {
      alive = false
      window.clearTimeout(slowTimer)
      video.removeEventListener('playing', onPlaying)
      video.onerror = null
      try {
        dash?.destroy()
      } catch {
        /* bỏ qua */
      }
      dashRef.current = null
      video.removeAttribute('src')
      video.load()
    }
  }, [detail, partId, useMp4, round, site])

  const pickQuality = (id: string) => {
    setQuality(id)
    const d = dashRef.current
    if (!d) return
    if (id === 'auto') {
      d.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: true } } } })
    } else {
      d.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: false } } } })
      d.setRepresentationForTypeById('video', id, true)
    }
  }

  const choosePart = (id: string) => {
    if (id === partId) return
    setStatus('loading')
    setError(null)
    setLevels([])
    setQuality('auto')
    setUseMp4(false)
    setPartId(id)
  }

  const retry = () => {
    setError(null)
    setStatus('loading')
    setUseMp4(false)
    setRound((r) => r + 1)
  }

  const parts = detail?.parts || []
  const idx = parts.findIndex((p) => p.id === partId)
  const next = idx >= 0 ? parts[idx + 1] : undefined
  const title = detail?.title || target.title || 'Bilibili'
  const partTitle = parts.length > 1 && idx >= 0 ? parts[idx].title : ''
  const liked = !!detail && favs.some((f) => f.id === detail.id && f.kind === detail.kind && (detail.kind !== 'ogv' || f.ep === partId))

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-ink-950 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/[0.06] bg-ink-950/90 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur sm:px-4">
        <button
          onClick={onClose}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-chalk-100 transition hover:bg-white/20"
        >
          <ChevronLeft size={16} /> Thoát
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-chalk-100">{title}</p>
          <p className="truncate font-mono text-[10.5px] uppercase tracking-wider text-chalk-400">
            {site === 'tv' ? 'bilibili.tv' : 'bilibili.com'}
            {partTitle ? ` · ${partTitle}` : ''}
          </p>
        </div>
        {detail && (
          <button
            onClick={() =>
              toggleBiliFav({
                kind: detail.kind,
                id: detail.id,
                ep: detail.kind === 'ogv' ? partId : '',
                title: detail.kind === 'ogv' && partTitle ? `${detail.title} · ${partTitle}` : detail.title,
                cover: parts[idx]?.cover || detail.cover,
                author: detail.author?.name || '',
              })
            }
            aria-pressed={liked}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              liked ? 'bg-gold-500 text-ink-950' : 'bg-white/10 text-chalk-100 hover:bg-white/20'
            }`}
          >
            <Heart size={14} fill={liked ? 'currentColor' : 'none'} /> {liked ? 'Đã thích' : 'Thích'}
          </button>
        )}
        {detail?.url && (
          <a
            href={detail.url}
            target="_blank"
            rel="noreferrer"
            className="hidden shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-chalk-100 hover:bg-white/20 sm:flex"
          >
            <ExternalLink size={14} /> Mở trên Bilibili
          </a>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4 p-0 sm:p-4 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="relative aspect-video max-h-[78vh] w-full overflow-hidden bg-black sm:rounded-xl">
            <video
              ref={videoRef}
              controls
              playsInline
              className="absolute inset-0 h-full w-full bg-black object-contain"
              onEnded={() => next && choosePart(next.id)}
            />
            {status === 'loading' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
                <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-gold-500" />
                <p className="text-sm text-chalk-200">Đang lấy luồng từ Bilibili…</p>
              </div>
            )}
            {status === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
                <p className="max-w-md text-sm text-chalk-200">{error?.msg || 'Không phát được video.'}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {error?.login && (
                    <button
                      onClick={() => onLogin(site)}
                      className="flex items-center gap-1.5 rounded-full bg-gold-500 px-4 py-2 text-sm font-semibold text-ink-950"
                    >
                      <LogIn size={15} /> Đăng nhập
                    </button>
                  )}
                  <button
                    onClick={retry}
                    className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-chalk-100 hover:bg-white/20"
                  >
                    <RefreshCw size={15} /> Thử lại
                  </button>
                  {error?.diag && detail && partId && (
                    <a
                      href={diagUrl(site, playParams(detail, partId))}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-chalk-100 hover:bg-white/20"
                      title="Mở kết quả kiểm tra từng bước của cầu nối — gửi cho người hỗ trợ"
                    >
                      <Stethoscope size={15} /> Kiểm tra cầu nối
                    </a>
                  )}
                  {detail?.url && (
                    <a
                      href={detail.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-chalk-100 hover:bg-white/20"
                    >
                      <ExternalLink size={15} /> Xem trên Bilibili
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Thanh chất lượng + cách phát */}
          <div className="flex flex-wrap items-center gap-2 px-3 pt-3 sm:px-0">
            {levels.length > 0 && (
              <select
                value={quality}
                onChange={(e) => pickQuality(e.target.value)}
                className="rounded-lg border border-white/15 bg-ink-900 px-2.5 py-1.5 font-mono text-[12px] text-chalk-200 outline-none"
              >
                <option value="auto">Tự động</option>
                {levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
            {play?.locked?.length ? (
              <button
                onClick={() => onLogin(site)}
                className="flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[12px] text-chalk-300 hover:bg-white/[0.1]"
                title="Đăng nhập tài khoản để mở chất lượng cao hơn"
              >
                <Lock size={13} /> {play.locked.join(', ')}
              </button>
            ) : null}

          </div>

          {/* Thông tin */}
          {detail && (
            <div className="px-3 pb-6 pt-3 sm:px-0">
              <h1 className="text-lg font-semibold leading-snug text-chalk-100">{detail.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-chalk-400">
                {detail.author.name && detail.author.id && (
                  <button
                    onClick={() => {
                      onChannel(site, detail.author.id, detail.author.name)
                      onClose()
                    }}
                    className="flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 text-chalk-200 transition enabled:hover:bg-white/[0.12]"
                  >
                    {detail.author.face ? (
                      <img src={detail.author.face} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded-full object-cover" />
                    ) : (
                      <UserRound size={16} className="ml-1" />
                    )}
                    {detail.author.name}
                  </button>
                )}
                {detail.views && <span>{detail.views} lượt xem</span>}
                {detail.date && <span>{detail.date.slice(0, 10)}</span>}
              </div>
              {detail.desc && (
                <p
                  onClick={() => setShowDesc((v) => !v)}
                  className={`mt-3 cursor-pointer whitespace-pre-line text-[13px] leading-relaxed text-chalk-300 ${showDesc ? '' : 'line-clamp-3'}`}
                >
                  {detail.desc}
                </p>
              )}
            </div>
          )}
        </div>

        {parts.length > 1 && (
          <aside className="w-full shrink-0 px-3 pb-10 sm:px-0 lg:w-[340px]">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-chalk-200">
              <ListVideo size={16} className="text-gold-500" />
              {detail?.kind === 'ogv' ? 'Danh sách tập' : 'Các phần'} · {parts.length}
            </p>
            <div className="max-h-[70vh] space-y-1 overflow-y-auto pr-1">
              {parts.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => choosePart(p.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition ${
                    p.id === partId ? 'bg-gold-500/15 text-gold-300' : 'text-chalk-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="w-7 shrink-0 font-mono text-[11px] text-chalk-500">{i + 1}</span>
                  <span className="line-clamp-2">{p.title}</span>
                  {p.id === partId && status === 'loading' && <Loader2 size={13} className="ml-auto shrink-0 animate-spin" />}
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
