import { useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, CloudDownload, FileUp, KeyRound, Link2, Loader2, Trash2 } from 'lucide-react'
import type { Channel } from '../lib/types'
import { fetchPlaylist, parseM3U, xtreamUrl } from '../lib/m3u'
import { addCustom, clearCustom, useStore } from '../lib/store'
import { ChannelCard } from '../components/ChannelCard'

type Mode = 'url' | 'xtream' | 'text' | 'file'

const TABS: { id: Mode; label: string; icon: typeof Link2 }[] = [
  { id: 'url', label: 'Link M3U', icon: Link2 },
  { id: 'xtream', label: 'Xtream Codes', icon: KeyRound },
  { id: 'text', label: 'Dán nội dung', icon: CloudDownload },
  { id: 'file', label: 'Tệp .m3u', icon: FileUp },
]

export function ImportView({ onPlay }: { onPlay: (ch: Channel) => void }) {
  const { custom } = useStore()
  const [mode, setMode] = useState<Mode>('url')
  const [url, setUrl] = useState('')
  const [base, setBase] = useState('')
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [okMsg, setOkMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const finish = (channels: Channel[], label: string) => {
    const total = addCustom(channels)
    setOkMsg(`Đã thêm ${channels.length} kênh từ ${label}. Tổng cộng ${total} kênh riêng của bạn.`)
    setError('')
  }

  const run = async (task: () => Promise<Channel[]>, label: string) => {
    setBusy(true)
    setError('')
    setOkMsg('')
    try {
      const channels = await task()
      finish(channels, label)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không đọc được nguồn này'
      setError(
        `${msg}. Nếu link bị chặn tải từ trình duyệt, hãy tải file .m3u về máy rồi chuyển sang tab “Tệp .m3u”.`,
      )
    } finally {
      setBusy(false)
    }
  }

  const submit = () => {
    if (mode === 'url') {
      if (!url.trim()) return setError('Dán link playlist M3U vào trước đã.')
      return run(() => fetchPlaylist(url.trim()), 'link M3U')
    }
    if (mode === 'xtream') {
      if (!base.trim() || !user.trim() || !pass.trim()) return setError('Điền đủ địa chỉ, tài khoản và mật khẩu.')
      return run(() => fetchPlaylist(xtreamUrl(base, user, pass)), 'tài khoản Xtream')
    }
    if (mode === 'text') {
      if (!text.trim()) return setError('Chưa có nội dung nào để đọc.')
      return run(async () => parseM3U(text), 'nội dung dán vào')
    }
    fileRef.current?.click()
    return undefined
  }

  const onFile = async (file?: File) => {
    if (!file) return
    const raw = await file.text()
    run(async () => parseM3U(raw), file.name)
  }

  return (
    <div className="section-wrap pb-24 lg:pb-10">
      <div className="container-fluid max-w-[900px]">
        <h1 className="fs-display font-title font-extrabold text-chalk-100">Nhập nguồn của bạn</h1>
        <p className="fs-small mt-1 text-chalk-400">
          Dán playlist M3U, tài khoản Xtream Codes hoặc kéo file .m3u vào đây — kênh của bạn nằm riêng, không lẫn với
          danh sách chung.
        </p>

        <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setMode(t.id)
                setError('')
                setOkMsg('')
              }}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                mode === t.id ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200 hover:bg-white/10'
              }`}
            >
              <t.icon size={13} /> {t.label}
            </button>
          ))}
        </div>

        <div className="panel mt-4 space-y-3 p-4">
          {mode === 'url' && (
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://nhà-cung-cấp.com/playlist.m3u"
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm text-chalk-100 outline-none placeholder:text-chalk-400 focus:border-gold-500/40"
            />
          )}

          {mode === 'xtream' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={base}
                onChange={(e) => setBase(e.target.value)}
                placeholder="http://domain:8080"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm text-chalk-100 outline-none placeholder:text-chalk-400 focus:border-gold-500/40"
              />
              <input
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Tài khoản"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm text-chalk-100 outline-none placeholder:text-chalk-400 focus:border-gold-500/40"
              />
              <input
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                placeholder="Mật khẩu"
                type="password"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-sm text-chalk-100 outline-none placeholder:text-chalk-400 focus:border-gold-500/40"
              />
            </div>
          )}

          {mode === 'text' && (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              placeholder={'#EXTM3U\n#EXTINF:-1 tvg-logo="..." group-title="Tin tức",VTV1\nhttps://.../vtv1.m3u8'}
              className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 font-mono text-[12px] leading-relaxed text-chalk-100 outline-none placeholder:text-chalk-400 focus:border-gold-500/40"
            />
          )}

          {mode === 'file' && (
            <div
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-10 text-center transition hover:border-gold-500/40"
            >
              <FileUp size={22} className="text-gold-400" />
              <p className="text-sm font-medium text-chalk-100">Bấm để chọn file .m3u / .m3u8</p>
              <p className="text-xs text-chalk-400">File nằm trên máy bạn, không upload đi đâu cả</p>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept=".m3u,.m3u8,text/plain"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />

          {mode !== 'file' && (
            <button
              onClick={submit}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-full bg-gold-500 px-5 py-2.5 text-sm font-bold text-ink-950 transition hover:bg-gold-400 disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <CloudDownload size={16} />}
              {busy ? 'Đang đọc playlist...' : 'Nhập kênh'}
            </button>
          )}

          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2.5 text-xs leading-relaxed text-red-300">
              <AlertCircle size={14} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          {okMsg && (
            <p className="flex items-start gap-2 rounded-xl bg-jade-500/10 px-3 py-2.5 text-xs text-jade-400">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> {okMsg}
            </p>
          )}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <h2 className="fs-subheading font-title font-bold text-chalk-100">
            Kênh riêng của bạn <span className="text-chalk-400">({custom.length})</span>
          </h2>
          {custom.length > 0 && (
            <button
              onClick={() => clearCustom()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-chalk-400 hover:text-red-400"
            >
              <Trash2 size={13} /> Xoá hết
            </button>
          )}
        </div>

        {custom.length === 0 ? (
          <p className="panel mt-3 px-4 py-8 text-center text-sm text-chalk-400">
            Chưa có kênh riêng. Nhập playlist ở trên là danh sách hiện ra ngay tại đây.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {custom.slice(0, 60).map((ch) => (
              <ChannelCard key={ch.id} ch={ch} onPlay={onPlay} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
