import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { isBridgeConfigured } from '../lib/bili'
import { biliApi, cardTarget, type BiliCard, type BiliChannel, type BiliTarget } from '../lib/biliVideo'

type Pick = { kind: 'channel'; id: string; name: string } | { kind: 'video'; target: BiliTarget }

/** Kết quả Bilibili (kênh + video) trong ô tìm kiếm ở thanh trên. */
export function BiliSearch({ query, onPick }: { query: string; onPick: (p: Pick) => void }) {
  const [chans, setChans] = useState<BiliChannel[]>([])
  const [videos, setVideos] = useState<BiliCard[]>([])
  const [busy, setBusy] = useState(false)
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2 || !isBridgeConfigured()) return
    let alive = true
    const t = window.setTimeout(() => {
      setBusy(true)
      biliApi
        .search('tv', q, 1)
        .then((r) => {
          if (!alive) return
          setChans((r.channels || []).slice(0, 8))
          setVideos(r.items.slice(0, 8))
        })
        .catch(() => alive && (setChans([]), setVideos([])))
        .finally(() => alive && setBusy(false))
    }, 450)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [q])

  if (q.length < 2 || !isBridgeConfigured()) return null
  return (
    <div className="mt-1 border-t border-white/[0.06] pt-1">
      <p className="flex items-center gap-2 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-chalk-500">
        Bilibili {busy && <Loader2 size={12} className="animate-spin" />}
      </p>
      {!busy && !chans.length && !videos.length && <p className="px-3 py-2 text-xs text-chalk-400">Không tìm thấy trên Bilibili.</p>}
      {chans.map((c) => (
        <button
          key={`c${c.id}`}
          onClick={() => onPick({ kind: 'channel', id: c.id, name: c.name })}
          className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-white/[0.06]"
        >
          {c.face ? (
            <img src={c.face} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="h-9 w-9 shrink-0 rounded-full bg-white/10" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-chalk-100">{c.name}</span>
            <span className="block truncate text-[11px] text-chalk-400">Kênh{c.fans ? ` · ${c.fans} người theo dõi` : ''}</span>
          </span>
        </button>
      ))}
      {videos.map((v) => (
        <button
          key={`v${v.kind}${v.id}`}
          onClick={() => onPick({ kind: 'video', target: cardTarget(v) })}
          className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-white/[0.06]"
        >
          <img src={v.cover} alt="" referrerPolicy="no-referrer" className="h-9 w-16 shrink-0 rounded-lg object-cover" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-chalk-100">{v.title}</span>
            <span className="block truncate text-[11px] text-chalk-400">{[v.author, v.duration].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
