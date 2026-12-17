import { useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, Loader2, RefreshCw, Search } from 'lucide-react'
import { fetchRoom, fetchRooms, parseRoomId, type BiliRoom } from '../lib/bili'
import { BiliPlayer } from '../components/BiliPlayer'

function fmtViewers(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}

/** Phòng live Bilibili (tab Live trong trang Bilibili). */
export function BiliLive({ onBridgeError }: { onBridgeError: () => void }) {
  const [rooms, setRooms] = useState<BiliRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [box, setBox] = useState('')
  const [open, setOpen] = useState<BiliRoom | null>(null)
  const page = useRef(1)

  const load = useCallback(async (append: boolean) => {
    setLoading(true)
    setError('')
    try {
      const list = await fetchRooms(page.current, 24)
      if (!list.length) {
        setError('Bilibili không trả về phòng nào — thử lại giúp mình.')
      } else {
        setRooms((prev) => {
          const seen = new Set((append ? prev : []).map((r) => r.id))
          return [...(append ? prev : []), ...list.filter((r) => !seen.has(r.id))]
        })
      }
    } catch {
      setError('Không gọi được máy chủ Bilibili — kiểm tra cầu nối bên dưới hoặc bấm thử lại.')
      onBridgeError()
    } finally {
      setLoading(false)
    }
  }, [onBridgeError])

  useEffect(() => {
    page.current = 1
    load(false)
  }, [load])

  const openById = async () => {
    const id = parseRoomId(box)
    if (!id) {
      setError('Dán số phòng hoặc link live.bilibili.com/... giúp mình.')
      return
    }
    setLoading(true)
    const room = await fetchRoom(id)
    setLoading(false)
    if (room) setOpen(room)
    else setError('Không tìm thấy phòng này (có thể đã đóng hoặc sai số phòng).')
  }

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-chalk-400">Phòng đang phát trực tiếp trên Bilibili — bấm là xem, có sẵn luồng dự phòng.</p>
        <button
          onClick={() => {
            page.current = 1
            load(false)
          }}
          className="flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3.5 py-2 text-sm text-chalk-200 transition hover:bg-white/[0.12]"
        >
          <RefreshCw size={15} /> Đổi danh sách
        </button>
      </header>


      <div className="mb-5 flex flex-wrap gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/[0.09] bg-ink-900 px-3 py-2.5">
          <Search size={16} className="shrink-0 text-chalk-400" />
          <input
            value={box}
            onChange={(e) => setBox(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') openById()
            }}
            placeholder="Dán số phòng hoặc link live.bilibili.com/123456 …"
            className="min-w-0 flex-1 bg-transparent text-sm text-chalk-100 placeholder:text-chalk-500 outline-none"
          />
        </div>
        <button
          onClick={openById}
          className="rounded-xl bg-gold-500 px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-110"
        >
          Mở phòng
        </button>
      </div>

      {error && <p className="mb-4 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {rooms.map((r) => (
          <button
            key={r.id}
            onClick={() => setOpen(r)}
            className="group overflow-hidden rounded-xl border border-white/[0.07] bg-ink-900 text-left transition hover:border-gold-500/40"
          >
            <div className="relative aspect-video overflow-hidden bg-ink-950">
              {r.cover ? (
                <img
                  src={r.cover}
                  alt={r.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-chalk-500">Không có ảnh</div>
              )}
              <span className="absolute left-1.5 top-1.5 rounded bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                Live
              </span>
              {!!r.online && (
                <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-chalk-200">
                  {fmtViewers(r.online)}
                </span>
              )}
            </div>
            <div className="p-2">
              <p className="line-clamp-2 text-[12.5px] font-medium leading-snug text-chalk-100">{r.title}</p>
              <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-wide text-chalk-400">
                {r.area || 'Bilibili'} {r.uname ? `· ${r.uname}` : ''}
              </p>
            </div>
          </button>
        ))}
      </div>

      {loading && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-chalk-400">
          <Loader2 size={16} className="animate-spin" /> Đang tải…
        </div>
      )}

      {!loading && rooms.length > 0 && (
        <div className="mt-6 flex justify-center">
          <button
            onClick={() => {
              page.current += 1
              load(true)
            }}
            className="rounded-full bg-white/[0.07] px-5 py-2.5 text-sm text-chalk-200 transition hover:bg-white/[0.12]"
          >
            Tải thêm phòng
          </button>
        </div>
      )}

      <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-chalk-500">
        Luồng phát lấy trực tiếp từ Bilibili, chất lượng phụ thuộc phòng và mạng của bạn.
        <a
          href="https://live.bilibili.com/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 underline decoration-dotted"
        >
          live.bilibili.com <ExternalLink size={11} />
        </a>
      </p>

      {open && <BiliPlayer room={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
