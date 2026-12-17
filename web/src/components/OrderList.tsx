import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, RotateCcw } from 'lucide-react'
import { arrange, getLayout, resetLayout, setLayout, useLayout, type LayoutKey } from '../lib/layout'

export type OrderItem = { id: string; label: string; sub?: string; face?: string }

/** Danh sách kéo thả / mũi tên để đổi thứ tự, nút mắt để ẩn/hiện. Lưu ngay khi đổi. */
export function OrderList({ layoutKey, items, title, hideable = true }: { layoutKey: LayoutKey; items: OrderItem[]; title: string; hideable?: boolean }) {
  useLayout()
  const [drag, setDrag] = useState<number | null>(null)
  const list = arrange(layoutKey, items, (x) => x.id, true)
  const hidden = new Set(getLayout(layoutKey).filter((e) => e.hidden).map((e) => e.id))

  const commit = (ids: string[], hide: Set<string>) => setLayout(layoutKey, ids.map((id) => (hide.has(id) ? { id, hidden: true } : { id })))
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to) return
    const ids = list.map((x) => x.id)
    const [m] = ids.splice(from, 1)
    ids.splice(to, 0, m)
    commit(ids, hidden)
  }
  const toggle = (id: string) => {
    const h = new Set(hidden)
    if (h.has(id)) h.delete(id)
    else h.add(id)
    commit(
      list.map((x) => x.id),
      h,
    )
  }

  return (
    <div className="mb-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-chalk-200">{title}</h3>
        <button onClick={() => resetLayout(layoutKey)} className="flex items-center gap-1 text-[11.5px] text-chalk-400 hover:text-chalk-200">
          <RotateCcw size={12} /> Mặc định
        </button>
      </div>
      <ul className="overflow-hidden rounded-xl border border-white/[0.07]">
        {list.map((it, i) => {
          const off = hidden.has(it.id)
          return (
            <li
              key={it.id}
              draggable
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== null) move(drag, i)
                setDrag(null)
              }}
              className={`flex items-center gap-2 border-b border-white/[0.05] bg-ink-950/40 px-2.5 py-2 last:border-b-0 ${
                drag === i ? 'opacity-50' : ''
              }`}
            >
              <GripVertical size={14} className="shrink-0 cursor-grab text-chalk-500" />
              {it.face && <img src={it.face} alt="" referrerPolicy="no-referrer" className="h-6 w-6 shrink-0 rounded-full object-cover" />}
              <span className={`min-w-0 flex-1 truncate text-[13px] ${off ? 'text-chalk-500 line-through' : 'text-chalk-100'}`}>
                {it.label}
                {it.sub && <span className="ml-1.5 text-[11px] text-chalk-500">{it.sub}</span>}
              </span>
              <button onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Lên" className="rounded-md p-1.5 text-chalk-300 hover:bg-white/[0.08] disabled:opacity-25">
                <ArrowUp size={14} />
              </button>
              <button
                onClick={() => move(i, i + 1)}
                disabled={i === list.length - 1}
                aria-label="Xuống"
                className="rounded-md p-1.5 text-chalk-300 hover:bg-white/[0.08] disabled:opacity-25"
              >
                <ArrowDown size={14} />
              </button>
              {hideable && (
                <button onClick={() => toggle(it.id)} aria-label={off ? 'Hiện' : 'Ẩn'} className="rounded-md p-1.5 text-chalk-300 hover:bg-white/[0.08]">
                  {off ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
