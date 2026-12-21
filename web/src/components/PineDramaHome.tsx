import { useEffect, useState } from 'react'
import { ArrowRight, Clapperboard } from 'lucide-react'
import { pdApi, usePdContinue, type PdItem } from '../lib/pinedrama'
import { PdCard } from '../views/PineDrama'
import { PineDramaPlayer } from './PineDramaPlayer'

/** Hàng "Phim ngắn" ở trang chủ: đang xem dở + thịnh hành. */
export function PineDramaHome({ onOpenAll }: { onOpenAll: () => void }) {
  const [items, setItems] = useState<PdItem[]>([])
  const [open, setOpen] = useState<PdItem | null>(null)
  const cont = usePdContinue()
  useEffect(() => {
    let alive = true
    pdApi
      .list('new')
      .then((p) => (p.items.length ? p : pdApi.list('trending')))
      .then((p) => alive && setItems(p.items.slice(0, 20)))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  const resumed = cont.slice(0, 6).map((r) => ({
    it: { id: r.id, title: r.title, cover: r.cover, episodes: r.episodes, views: 0, categories: '', tags: [], desc: '', hot: false, isNew: false, channel: '' } as PdItem,
    note: `Tập ${r.ep}${r.episodes ? `/${r.episodes}` : ''}`,
  }))
  const list = [...resumed, ...items.filter((x) => !resumed.some((r) => r.it.id === x.id)).map((it) => ({ it, note: undefined as string | undefined }))]
  if (!list.length) return null
  return (
    <section className="section-wrap py-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-title text-[clamp(1.35rem,2.2vw,1.75rem)] font-bold text-chalk-100">
            <Clapperboard size={20} className="text-gold-500" /> Phim ngắn
          </h2>
          <p className="text-[13px] text-chalk-400">Phim ngắn tiếng Việt từ PineDrama · 1–3 phút mỗi tập</p>
        </div>
        <button onClick={onOpenAll} className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-gold-400 hover:text-gold-300">
          Xem tất cả <ArrowRight size={14} />
        </button>
      </div>
      <div className="no-scrollbar -mx-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto px-1 pb-2">
        {list.map(({ it, note }) => (
          <div key={it.id} className="w-[132px] shrink-0 snap-start sm:w-[150px]">
            <PdCard it={it} note={note} onOpen={() => setOpen(it)} />
          </div>
        ))}
      </div>
      {open && <PineDramaPlayer key={open.id} seed={open} onClose={() => setOpen(null)} />}
    </section>
  )
}
