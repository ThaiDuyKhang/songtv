import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Loader2, Plug, Radio, RefreshCw, Search, Settings2 } from 'lucide-react'
import { fetchRoom, fetchRooms, getBridgeBase, hasManualBridge, parseRoomId, setBridgeBase, testBridge, type BiliRoom } from '../lib/bili'
import { BiliPlayer } from '../components/BiliPlayer'

function fmtViewers(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}

export function Bilibili() {
  const [rooms, setRooms] = useState<BiliRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [box, setBox] = useState('')
  const [open, setOpen] = useState<BiliRoom | null>(null)
  const [bridgeOpen, setBridgeOpen] = useState(false)
  const [bridgeInput, setBridgeInput] = useState(getBridgeBase())
  const [bridgeMsg, setBridgeMsg] = useState('')
  const [testing, setTesting] = useState(false)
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
      setBridgeOpen(true)
    } finally {
      setLoading(false)
    }
  }, [])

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
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-24 pt-5 lg:pb-10">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-title text-2xl font-bold text-chalk-100">
            <Radio className="text-gold-500" size={22} /> Bilibili live
          </h1>
          <p className="mt-1 text-sm text-chalk-400">
            Phòng đang phát trực tiếp trên Bilibili — bấm là xem, có sẵn luồng dự phòng.
          </p>
        </div>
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


      <div className="mb-4 rounded-xl border border-white/[0.09] bg-ink-900/70">
        <button
          onClick={() => setBridgeOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
        >
          <span className="flex items-center gap-2 text-[12.5px] text-chalk-300">
            <Plug size={14} className="text-gold-500" />
            Cầu nối dữ liệu:{' '}
            <span className="font-mono text-[11.5px] text-chalk-400">
              {hasManualBridge() ? getBridgeBase() : 'chưa thiết lập — bấm để cấu hình'}
            </span>
          </span>
          <Settings2 size={15} className="shrink-0 text-chalk-400" />
        </button>
        {bridgeOpen && (
          <div className="border-t border-white/[0.07] px-3.5 py-3">
            <p className="text-[12px] leading-relaxed text-chalk-400">
              Bilibili không mở API cho tên miền khác, nên web cần một cầu nối nhỏ chạy trên VPS của bạn.
              Mở thư mục <span className="font-mono text-chalk-200">bilibili-bridge</span> trong bộ source, chạy{' '}
              <span className="font-mono text-chalk-200">node server.js</span>, rồi dán địa chỉ vào đây
              (ví dụ <span className="font-mono text-chalk-200">https://bili.tenmiencuaban.com</span>).
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-chalk-500">
              Lưu ý: trang này chạy https nên cầu nối cũng phải https, không thì trình duyệt chặn.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <input
                value={bridgeInput}
                onChange={(e) => setBridgeInput(e.target.value)}
                placeholder="https://bili.tenmiencuaban.com"
                className="min-w-0 flex-1 rounded-lg border border-white/[0.09] bg-ink-950 px-3 py-2 font-mono text-[12px] text-chalk-100 placeholder:text-chalk-500 outline-none"
              />
              <button
                onClick={async () => {
                  setTesting(true)
                  setBridgeMsg('')
                  const r = await testBridge(bridgeInput.trim().replace(/\/+$/, ''))
                  setTesting(false)
                  setBridgeMsg(r.ok ? 'Kết nối được, đã lưu.' : `Chưa gọi được (${r.detail}).`)
                  if (r.ok) {
                    setBridgeBase(bridgeInput)
                    setBridgeInput(getBridgeBase())
                    page.current = 1
                    load(false)
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-2 text-[12.5px] font-semibold text-ink-950 transition hover:brightness-110"
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Kiểm tra & lưu
              </button>
              <button
                onClick={() => {
                  setBridgeBase('')
                  setBridgeInput(getBridgeBase())
                  setBridgeMsg('Đã xoá, dùng địa chỉ mặc định.')
                }}
                className="rounded-lg bg-white/[0.06] px-3 py-2 text-[12.5px] text-chalk-300 transition hover:bg-white/[0.12]"
              >
                Đặt lại
              </button>
            </div>
            {bridgeMsg && <p className="mt-2 text-[12px] text-gold-400">{bridgeMsg}</p>}
          </div>
        )}
      </div>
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
