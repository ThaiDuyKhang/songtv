import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Loader2, Play, Radio } from 'lucide-react'
import type { Channel } from '../lib/types'
import { loadCountry } from '../lib/catalog'
import { epgApi, fmtClock, dayKey, dayLabel, type EpgNow, type EpgProg } from '../lib/epg'
import { useSiteEditable } from '../lib/site'

/** Tab Lịch phát sóng: chọn kênh (có EPG) + ngày, xem lịch, highlight chương trình đang chiếu, bấm xem kênh. */
export function EpgView({ onPlay }: { onPlay: (ch: Channel) => void }) {
  const [chans, setChans] = useState<Channel[]>([])
  const [nowMap, setNowMap] = useState<Record<string, EpgNow>>({})
  const [withEpg, setWithEpg] = useState<Channel[]>([])
  const [sel, setSel] = useState<string>('')
  const [date, setDate] = useState<Date>(new Date())
  const [items, setItems] = useState<EpgProg[]>([])
  const [loading, setLoading] = useState(true)
  const [dayLoading, setDayLoading] = useState(false)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(() => Date.now())
  const nowRef = useRef<HTMLLIElement>(null)
  const { canEdit } = useSiteEditable()

  // cập nhật "đang chiếu" mỗi phút
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 60e3)
    return () => clearInterval(t)
  }, [])

  // nạp kênh VN rồi hỏi đang chiếu gì → chỉ giữ kênh có lịch
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const vn = await loadCountry('VN')
        if (!alive) return
        setChans(vn)
        const nm = await epgApi.now(vn.map((c) => ({ id: c.id, name: c.n })))
        if (!alive) return
        setNowMap(nm)
        const has = vn.filter((c) => nm[c.id] && (nm[c.id].now || nm[c.id].next))
        setWithEpg(has)
        setSel((s) => s || has[0]?.id || '')
        if (!has.length) setErr('empty')
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : String(e))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const selCh = useMemo(() => withEpg.find((c) => c.id === sel) || chans.find((c) => c.id === sel), [withEpg, chans, sel])

  // nạp lịch khi đổi kênh / ngày
  useEffect(() => {
    if (!selCh) return
    let alive = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDayLoading(true)
    epgApi
      .day(selCh.id, selCh.n, dayKey(date))
      .then((d) => alive && setItems(d.items))
      .catch(() => alive && setItems([]))
      .finally(() => alive && setDayLoading(false))
    return () => {
      alive = false
    }
  }, [selCh, date])

  // cuộn tới chương trình đang chiếu
  useEffect(() => {
    if (!dayLoading) nowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [dayLoading, items])

  const days = useMemo(() => Array.from({ length: 4 }, (_, i) => new Date(tick + i * 86400e3)), [tick])
  const isToday = dayKey(date) === dayKey(new Date())

  if (loading)
    return (
      <div className="flex w-full items-center justify-center py-24 text-chalk-400">
        <Loader2 className="animate-spin" />
      </div>
    )

  if (err === 'empty' || (!withEpg.length && !loading))
    return (
      <div className="mx-auto max-w-lg px-6 py-20 text-center">
        <CalendarDays className="mx-auto mb-4 text-chalk-600" size={40} />
        <h1 className="mb-2 font-title text-xl font-bold text-chalk-100">Lịch phát sóng chưa sẵn sàng</h1>
        {canEdit ? (
          <p className="text-[13.5px] leading-relaxed text-chalk-400">
            Chưa lấy được dữ liệu lịch từ nguồn EPG. Đặt link nguồn XMLTV trong tệp{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-chalk-200">data/epg-sources.txt</code> trên máy chủ, rồi chờ vài phút.
          </p>
        ) : (
          <p className="text-[13.5px] leading-relaxed text-chalk-400">Lịch phát sóng đang được cập nhật, vui lòng quay lại sau.</p>
        )}
      </div>
    )

  return (
    <div className="w-full px-[var(--section-px)] pb-24 pt-5 lg:pb-10">
      <div className="mb-4 flex items-center gap-2">
        <CalendarDays className="text-gold-500" size={22} />
        <h1 className="font-title text-[24px] font-bold text-chalk-100">Lịch phát sóng</h1>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-chalk-500">{withEpg.length} kênh</span>
      </div>

      {/* chọn ngày */}
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
        {days.map((d) => (
          <button
            key={dayKey(d)}
            onClick={() => setDate(d)}
            className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
              dayKey(d) === dayKey(date) ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.05] text-chalk-300 hover:text-chalk-100'
            }`}
          >
            {dayLabel(d)}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,300px)_1fr]">
        {/* danh sách kênh */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-2 lg:max-h-[72vh] lg:flex-col lg:overflow-y-auto lg:pb-0 lg:pr-1">
          {withEpg.map((c) => {
            const nn = nowMap[c.id]
            return (
              <button
                key={c.id}
                onClick={() => setSel(c.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition lg:w-full ${
                  c.id === sel ? 'border-gold-500/50 bg-gold-500/10' : 'border-white/[0.07] bg-ink-900 hover:border-white/20'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-800">
                  {c.l ? <img src={c.l} alt="" className="h-full w-full object-contain" loading="lazy" referrerPolicy="no-referrer" /> : <Radio size={16} className="text-chalk-500" />}
                </div>
                <div className="min-w-0 max-w-[160px] lg:max-w-none">
                  <p className="truncate text-[13px] font-semibold text-chalk-100">{c.n}</p>
                  <p className="truncate text-[11.5px] text-chalk-400">{nn?.now?.title || nn?.next?.title || '—'}</p>
                </div>
              </button>
            )
          })}
        </div>

        {/* lịch của kênh đang chọn */}
        <div className="min-w-0">
          {selCh && (
            <div className="mb-3 flex items-center gap-3">
              <h2 className="font-title text-[18px] font-bold text-chalk-100">{selCh.n}</h2>
              <button
                onClick={() => onPlay(selCh)}
                className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3.5 py-1.5 text-[12.5px] font-bold text-ink-950 hover:bg-gold-400"
              >
                <Play size={13} fill="currentColor" /> Xem kênh
              </button>
            </div>
          )}

          {dayLoading ? (
            <div className="flex items-center gap-2 py-10 text-chalk-400">
              <Loader2 size={16} className="animate-spin" /> Đang tải lịch…
            </div>
          ) : !items.length ? (
            <p className="py-10 text-[13.5px] text-chalk-400">Kênh này chưa có lịch cho ngày đã chọn.</p>
          ) : (
            <ol className="overflow-hidden rounded-xl border border-white/[0.07]">
              {items.map((p, i) => {
                const live = isToday && p.start <= tick && (p.stop ? tick < p.stop : true)
                const past = isToday && p.stop && p.stop <= tick
                const pct = live && p.stop ? Math.min(100, Math.max(0, ((tick - p.start) / (p.stop - p.start)) * 100)) : 0
                return (
                  <li
                    key={i}
                    ref={live ? nowRef : undefined}
                    className={`flex gap-3 border-b border-white/[0.05] px-3 py-2.5 last:border-0 ${live ? 'bg-gold-500/10' : past ? 'opacity-50' : ''}`}
                  >
                    <div className="w-12 shrink-0 pt-0.5 font-mono text-[12.5px] text-chalk-300">{fmtClock(p.start)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className={`text-[13.5px] ${live ? 'font-bold text-gold-300' : 'font-medium text-chalk-100'}`}>{p.title}</p>
                        {live && <span className="shrink-0 rounded bg-gold-500 px-1.5 py-0.5 font-mono text-[9px] font-bold text-ink-950">ĐANG CHIẾU</span>}
                      </div>
                      {p.desc && <p className="mt-0.5 line-clamp-2 text-[12px] text-chalk-400">{p.desc}</p>}
                      {live && p.stop > 0 && (
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full bg-gold-500" style={{ width: pct + '%' }} />
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}
