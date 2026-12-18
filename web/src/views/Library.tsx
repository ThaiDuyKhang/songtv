import { useState } from 'react'
import { Clock, Heart, Tv2 } from 'lucide-react'
import type { Channel } from '../lib/types'
import { useStore } from '../lib/store'
import { ChannelCard } from '../components/ChannelCard'

export function Library({
  onPlay,
  onBrowse,
  tabReq,
}: {
  onPlay: (ch: Channel) => void
  onBrowse: () => void
  tabReq?: { tab: 'fav' | 'recent'; n: number } | null
}) {
  const { fav, recent } = useStore()
  const [tab, setTab] = useState<'fav' | 'recent'>(tabReq?.tab || 'fav')
  // yêu cầu mở tab từ menu tài khoản (n đổi mỗi lần bấm)
  const [seenTab, setSeenTab] = useState(tabReq?.n ?? 0)
  if (tabReq && tabReq.n !== seenTab) {
    setSeenTab(tabReq.n)
    setTab(tabReq.tab)
  }
  const list = tab === 'fav' ? fav : recent

  return (
    <div className="section-wrap pb-24 lg:pb-10">
      <div className="container-fluid">
        <h1 className="fs-display font-title font-extrabold text-chalk-100">Thư viện của tôi</h1>
        <p className="fs-small mt-1 text-chalk-400">Lưu trên thiết bị này — mở lại là còn nguyên.</p>

        <div className="mt-5 flex gap-2">
          <button
            onClick={() => setTab('fav')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === 'fav' ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200'
            }`}
          >
            <Heart size={13} /> Yêu thích {fav.length}
          </button>
          <button
            onClick={() => setTab('recent')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === 'recent' ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.06] text-chalk-200'
            }`}
          >
            <Clock size={13} /> Vừa xem {recent.length}
          </button>
        </div>

        {list.length === 0 ? (
          <div className="panel mt-5 flex flex-col items-center gap-3 px-6 py-16 text-center">
            <Tv2 size={26} className="text-chalk-400" />
            <p className="text-sm text-chalk-200">
              {tab === 'fav' ? 'Chưa lưu kênh nào.' : 'Chưa xem kênh nào.'}
            </p>
            <button onClick={onBrowse} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-chalk-100 hover:bg-white/15">
              Đi chọn kênh
            </button>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {list.map((ch) => (
              <ChannelCard key={ch.id} ch={ch} onPlay={onPlay} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
