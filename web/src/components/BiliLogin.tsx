import { useCallback, useEffect, useState } from 'react'
import { Check, Cookie, Loader2, QrCode, RefreshCw, X } from 'lucide-react'
import { BiliError, SITE_NAME, biliApi, type BiliSite, type BiliUser } from '../lib/biliVideo'

type QrState = { img: string; key: string; hint: string } | null

/** Đăng nhập tài khoản Bilibili: quét QR bằng app, hoặc dán cookie SESSDATA. */
export function BiliLogin({ site, onClose, onDone }: { site: BiliSite; onClose: () => void; onDone: (u: BiliUser) => void }) {
  const [tab, setTab] = useState<'qr' | 'cookie'>('qr')
  const [qr, setQr] = useState<QrState>(null)
  const [qrStatus, setQrStatus] = useState<'loading' | 'waiting' | 'scanned' | 'expired' | 'error'>('loading')
  const [msg, setMsg] = useState('')
  const [cookie, setCookie] = useState('')
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)

  const finish = useCallback(
    (u: BiliUser) => {
      onDone(u)
      onClose()
    },
    [onDone, onClose],
  )

  // Lấy mã QR
  useEffect(() => {
    if (tab !== 'qr') return
    let alive = true
    ;(async () => {
      try {
        const r = await biliApi.loginQr(site)
        const QR = await import('qrcode')
        const img = await QR.toDataURL(r.url, { margin: 1, width: 240, color: { dark: '#05070e', light: '#ffffff' } })
        if (!alive) return
        setQr({ img, key: r.key, hint: r.hint || '' })
        setQrStatus('waiting')
        setMsg('')
      } catch (e) {
        if (!alive) return
        setQrStatus('error')
        setMsg(e instanceof BiliError ? e.message : 'Không lấy được mã QR.')
      }
    })()
    return () => {
      alive = false
    }
  }, [tab, site, round])

  // Hỏi trạng thái quét mỗi 2 giây
  useEffect(() => {
    if (tab !== 'qr' || !qr || (qrStatus !== 'waiting' && qrStatus !== 'scanned')) return
    let alive = true
    const t = window.setInterval(async () => {
      try {
        const r = await biliApi.loginPoll(site, qr.key)
        if (!alive) return
        if (r.status === 'ok' && r.user) finish(r.user)
        else if (r.status === 'error') {
          setQrStatus('error')
          setMsg(r.message || 'Đăng nhập không thành công.')
        } else setQrStatus(r.status as typeof qrStatus)
      } catch (e) {
        if (!alive) return
        setQrStatus('error')
        setMsg(e instanceof BiliError ? e.message : 'Lỗi khi kiểm tra mã QR.')
      }
    }, 2000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [tab, qr, qrStatus, site, finish])

  const newQr = () => {
    setQr(null)
    setQrStatus('loading')
    setRound((r) => r + 1)
  }

  const submitCookie = async () => {
    setBusy(true)
    setMsg('')
    try {
      const r = await biliApi.loginCookie(site, cookie)
      finish(r.user)
    } catch (e) {
      setMsg(e instanceof BiliError ? e.message : 'Không đăng nhập được.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/[0.09] bg-ink-900 p-5 shadow-card"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-title text-lg font-bold text-chalk-100">Đăng nhập {SITE_NAME[site]}</h2>
          <button onClick={onClose} className="rounded-full p-1.5 text-chalk-400 hover:bg-white/10" aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-ink-950 p-1">
          {(
            [
              ['qr', 'Quét mã QR', QrCode],
              ['cookie', 'Dán cookie', Cookie],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id)
                setMsg('')
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] transition ${
                tab === id ? 'bg-white/10 text-gold-400' : 'text-chalk-400 hover:text-chalk-200'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        {tab === 'qr' ? (
          <div className="flex flex-col items-center text-center">
            <div className="relative flex h-[240px] w-[240px] items-center justify-center overflow-hidden rounded-xl bg-white">
              {qr ? (
                <img src={qr.img} alt="Mã QR đăng nhập" className={qrStatus === 'expired' ? 'opacity-20' : ''} />
              ) : (
                <Loader2 className="animate-spin text-ink-600" />
              )}
              {qrStatus === 'scanned' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/90 text-ink-900">
                  <Check size={36} className="text-jade-600" />
                  <p className="text-sm font-semibold">Đã quét — xác nhận trên điện thoại</p>
                </div>
              )}
              {qrStatus === 'expired' && (
                <button onClick={newQr} className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-ink-900">
                  <RefreshCw size={28} />
                  <span className="text-sm font-semibold">Mã hết hạn — bấm để lấy mã mới</span>
                </button>
              )}
            </div>
            <p className="mt-3 text-[12.5px] text-chalk-300">
              {qr?.hint || (site === 'tv' ? 'Mở app Bilibili (Bstation) → quét mã' : 'Mở app Bilibili (哔哩哔哩) → quét mã')}
            </p>
            {qrStatus === 'error' && (
              <button onClick={newQr} className="mt-2 flex items-center gap-1.5 text-[12px] text-gold-400 underline">
                <RefreshCw size={12} /> Thử lại
              </button>
            )}
          </div>
        ) : (
          <div>
            <p className="text-[12px] leading-relaxed text-chalk-400">
              Đăng nhập {SITE_NAME[site]} trên máy tính → F12 → <b className="text-chalk-200">Application</b> →{' '}
              <b className="text-chalk-200">Cookies</b> → chép giá trị <span className="font-mono text-chalk-200">SESSDATA</span>{' '}
              (hoặc cả dòng cookie) rồi dán vào đây.
            </p>
            <textarea
              value={cookie}
              onChange={(e) => setCookie(e.target.value)}
              rows={4}
              placeholder="SESSDATA=…; bili_jct=…"
              className="mt-3 w-full resize-none rounded-lg border border-white/[0.09] bg-ink-950 px-3 py-2 font-mono text-[11.5px] text-chalk-100 outline-none placeholder:text-chalk-500"
            />
            <button
              disabled={busy || !cookie.trim()}
              onClick={submitCookie}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gold-500 py-2.5 text-sm font-semibold text-ink-950 transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Đăng nhập
            </button>
          </div>
        )}

        {msg && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{msg}</p>}
        <p className="mt-4 text-[11px] leading-relaxed text-chalk-500">
          Cookie chỉ lưu trên cầu nối của bạn, gắn với trình duyệt này. Đăng xuất là xoá ngay.
        </p>
      </div>
    </div>
  )
}
