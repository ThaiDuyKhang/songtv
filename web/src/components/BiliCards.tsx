import { Play, UserRound } from 'lucide-react'
import { timeAgo, type BiliCard, type BiliChannel } from '../lib/biliVideo'

export function BiliVideoCard({ item, onOpen, onAuthor }: { item: BiliCard; onOpen: () => void; onAuthor?: () => void }) {
  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-xl border border-white/[0.07] bg-ink-900 transition hover:border-gold-500/40">
      <button onClick={onOpen} className="block w-full text-left">
        <div className="relative aspect-video overflow-hidden bg-ink-950">
          {item.cover ? (
            <img
              src={item.cover}
              alt={item.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-chalk-500">
              <Play size={22} />
            </div>
          )}
          {item.kind === 'ogv' && (
            <span className="absolute left-1.5 top-1.5 rounded bg-gold-500 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink-950">
              Phim
            </span>
          )}
          {(item.duration || item.badge) && (
            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-chalk-100">
              {item.duration || item.badge}
            </span>
          )}
        </div>
        <p className="line-clamp-2 box-content min-h-[2.75em] px-2 pt-2 text-[12.5px] font-medium leading-snug text-chalk-100">{item.title}</p>
      </button>
      <div className="mt-auto flex items-center gap-2 px-2 pb-2 pt-1 font-mono text-[10px] text-chalk-400">
        {item.author ? (
          <button
            disabled={!onAuthor || !item.authorId}
            onClick={onAuthor}
            className="min-w-0 truncate text-left enabled:hover:text-gold-400"
          >
            {item.author}
          </button>
        ) : (
          <span className="truncate">{item.badge}</span>
        )}
        {item.ts ? (
          <span className="ml-auto shrink-0 text-gold-400/90">{timeAgo(item.ts)}</span>
        ) : (
          item.views && <span className="ml-auto shrink-0">{item.views}</span>
        )}
      </div>
    </div>
  )
}

export function BiliChannelChip({ ch, onOpen }: { ch: BiliChannel; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-ink-900 p-2.5 text-left transition hover:border-gold-500/40"
    >
      {ch.face ? (
        <img src={ch.face} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-chalk-400">
          <UserRound size={18} />
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-chalk-100">{ch.name}</span>
        <span className="block truncate text-[11px] text-chalk-400">{ch.fans ? `${ch.fans} người theo dõi` : ch.sign || `UID ${ch.id}`}</span>
      </span>
    </button>
  )
}
