import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, Clock, Loader2, Play, Radio, Share2, X } from 'lucide-react'
import type { Channel } from '../lib/types'
import { loadCountry } from '../lib/catalog'
import { epgApi, fmtClock, fmtDateFull, dayKey, dayLabel, dayCountFrom, type EpgNow, type EpgProg } from '../lib/epg'
import { useSiteEditable } from '../lib/site'

/** Tab Lịch phát sóng: chọn kênh (có EPG) + ngày, xem lịch, highlight chương trình đang chiếu, bấm xem kênh / xem chi tiết. */
export function EpgView({ onPlay }: { onPlay: (ch: Channel) => void }) {
  const [chans, setChans] = useState<Channel[]>([])
  const [nowMap, setNowMap] = useState<Record<string, EpgNow>>({})
  const [withEpg, setWithEpg] = useState<Channel[]>([])
  const [sel, setSel] = useState<string>('')
  const [dayOffset, setDayOffset] = useState(0)
  const [nDays, setNDays] = useState(1)
  const [items, setItems] = useState<EpgProg[]>([])
  const [loading, setLoading] = useState(true)
  const [dayLoading, setDayLoading] = useState(false)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(() => Date.now())
  const [detail, setDetail] = useState<EpgProg | null>(null)
  const nowRef = useRef<HTMLLIElement>(null)
  const { canEdit } = useSiteEditable()

  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 60e3)
    return () => clearInterval(t)
  }, [])

  // nạp kênh VN + đang chiếu + khoảng ngày có lịch
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [vn, st] = await Promise.all([loadCountry('VN'), epgApi.status().catch(() => null)])
        if (!alive) return
        setChans(vn)
        if (st?.maxStart) setNDays(dayCountFrom(st.maxStart))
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
  const dateObj = useMemo(() => new Date(tick + dayOffset * 86400e3), [tick, dayOffset])
  const isToday = dayOffset === 0

  // nạp lịch khi đổi kênh / ngày
  useEffect(() => {
    if (!selCh) return
    let alive = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDayLoading(true)
    epgApi
      .day(selCh.id, selCh.n, dayKey(dateObj))
      .then((d) => alive && setItems(d.items))
      .catch(() => alive && setItems([]))
      .finally(() => alive && setDayLoading(false))
    return () => {
      alive = false
    }
  }, [selCh, dateObj])

  // tự cuộn tới chương trình đang chiếu (trong khung cuộn)
  useEffect(() => {
    if (!dayLoading && nowRef.current) nowRef.current.scrollIntoView({ block: 'center' })
  }, [dayLoading, items])

  const days = Array.from({ length: nDays }, (_, i) => i)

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

      {/* chọn ngày — chỉ hiện ngày có dữ liệu */}
      {nDays > 1 && (
        <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
          {days.map((off) => (
            <button
              key={off}
              onClick={() => setDayOffset(off)}
              className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
                off === dayOffset ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.05] text-chalk-300 hover:text-chalk-100'
              }`}
            >
              {dayLabel(new Date(tick + off * 86400e3))}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:h-[72vh] lg:grid-cols-[minmax(0,300px)_1fr]">
        {/* danh sách kênh */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto rounded-xl pb-2 lg:h-full lg:flex-col lg:overflow-y-auto lg:border lg:border-white/[0.06] lg:bg-ink-900/40 lg:p-2">
          {withEpg.map((c) => {
            const nn = nowMap[c.id]
            return (
              <button
                key={c.id}
                onClick={() => setSel(c.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition lg:w-full ${
                  c.id === sel
                    ? 'border-gold-500/50 bg-gold-500/10'
                    : 'border-white/[0.07] bg-ink-900 hover:border-white/20 lg:border-transparent lg:bg-transparent lg:hover:bg-white/[0.04]'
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

        {/* lịch của kênh đang chọn — khung cao bằng cột kênh, cuộn bên trong */}
        <div className="flex min-h-0 flex-col lg:h-full">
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

          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/[0.07] max-lg:max-h-[60vh]">
            {dayLoading ? (
              <div className="flex items-center gap-2 p-6 text-chalk-400">
                <Loader2 size={16} className="animate-spin" /> Đang tải lịch…
              </div>
            ) : !items.length ? (
              <p className="p-6 text-[13.5px] text-chalk-400">Kênh này chưa có lịch cho ngày đã chọn.</p>
            ) : (
              <ol>
                {items.map((p, i) => {
                  const live = isToday && p.start <= tick && (p.stop ? tick < p.stop : true)
                  const past = isToday && p.stop > 0 && p.stop <= tick
                  const pct = live && p.stop ? Math.min(100, Math.max(0, ((tick - p.start) / (p.stop - p.start)) * 100)) : 0
                  return (
                    <li
                      key={i}
                      ref={live ? nowRef : undefined}
                      onClick={() => setDetail(p)}
                      className={`flex cursor-pointer gap-3 border-b border-white/[0.05] px-3 py-2.5 last:border-0 hover:bg-white/[0.03] ${live ? 'bg-gold-500/10' : past ? 'opacity-50' : ''}`}
                    >
                      <div className="w-12 shrink-0 pt-0.5 font-mono text-[12.5px] text-chalk-300">{fmtClock(p.start)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className={`text-[13.5px] ${live ? 'font-bold text-gold-300' : 'font-medium text-chalk-100'}`}>{p.title}</p>
                          {live && <span className="shrink-0 rounded bg-gold-500 px-1.5 py-0.5 font-mono text-[9px] font-bold text-ink-950">ĐANG CHIẾU</span>}
                        </div>
                        {p.desc && <p className="mt-0.5 line-clamp-1 text-[12px] text-chalk-400">{p.desc}</p>}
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

      {detail && selCh && (
        <ProgDetail prog={detail} ch={selCh} now={tick} onClose={() => setDetail(null)} onPlay={() => { onPlay(selCh); setDetail(null) }} />
      )}
    </div>
  )
}

/** Hộp chi tiết chương trình. */
function ProgDetail({ prog, ch, now, onClose, onPlay }: { prog: EpgProg; ch: Channel; now: number; onClose: () => void; onPlay: () => void }) {
  const [copied, setCopied] = useState(false)
  const stop = prog.stop || prog.start + 3600e3
  const live = prog.start <= now && now < stop
  const past = stop <= now
  const durMin = Math.max(1, Math.round((stop - prog.start) / 60000))
  const doneMin = Math.max(0, Math.round((Math.min(now, stop) - prog.start) / 60000))
  const leftMin = Math.max(0, Math.round((stop - now) / 60000))
  const pct = live ? Math.min(100, Math.max(0, ((now - prog.start) / (stop - prog.start)) * 100)) : past ? 100 : 0

  const share = () => {
    const txt = `${prog.title} — ${ch.n}\n${fmtClock(prog.start)} - ${fmtClock(stop)} · ${new Date(prog.start).toLocaleDateString('vi-VN')}`
    navigator.clipboard?.writeText(txt).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/[0.08] bg-ink-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 flex items-center justify-between border-b border-white/[0.06] bg-ink-900 px-4 py-3">
          <span className="text-[13px] font-semibold text-chalk-300">Chi tiết chương trình</span>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-chalk-300 hover:bg-white/15">
            <X size={16} />
          </button>
        </div>

        <div className="p-4">
          <div className="mb-3 flex aspect-[16/7] items-center justify-center overflow-hidden rounded-xl bg-ink-800">
            {ch.l ? <img src={ch.l} alt="" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain p-6" /> : <Radio className="text-chalk-600" size={40} />}
          </div>

          <h3 className="font-title text-[20px] font-bold leading-tight text-chalk-100">{prog.title}</h3>
          <p className="mt-1 font-mono text-[12.5px] text-chalk-400">
            {fmtClock(prog.start)} – {fmtClock(stop)}
          </p>

          <div className="mt-3 rounded-xl border border-white/[0.07] bg-ink-950/60 p-3">
            <div className="flex items-center gap-1.5 text-[12px] font-bold">
              {live ? (
                <span className="flex items-center gap-1.5 text-red-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> ĐANG PHÁT SÓNG
                </span>
              ) : past ? (
                <span className="flex items-center gap-1.5 text-chalk-300">
                  <Check size={13} /> ĐÃ PHÁT SÓNG
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-gold-400">
                  <Clock size={13} /> SẮP PHÁT SÓNG
                </span>
              )}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-gold-500 to-jade-500" style={{ width: pct + '%' }} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[11px] text-chalk-400">
              <span>{past ? `Đã phát ${durMin} phút` : live ? `Đã phát ${doneMin} phút` : 'Chưa bắt đầu'}</span>
              <span>{past ? 'Đã kết thúc' : live ? `Còn ${leftMin} phút` : `${durMin} phút`}</span>
            </div>
          </div>

          {prog.desc && (
            <div className="mt-3">
              <p className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-chalk-500">Mô tả</p>
              <p className="text-[13px] leading-relaxed text-chalk-200">{prog.desc}</p>
            </div>
          )}

          <p className="mb-2 mt-3 font-mono text-[10.5px] uppercase tracking-[0.14em] text-chalk-500">Thông tin</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['Bắt đầu', fmtDateFull(prog.start)],
              ['Kết thúc', fmtDateFull(stop)],
              ['Thời lượng', `${durMin} phút`],
              ['Kênh phát sóng', ch.n],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-white/[0.06] bg-ink-950/50 px-3 py-2">
                <p className="text-[11px] text-chalk-500">{k}</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-chalk-100">{v}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 flex gap-2">
            <button onClick={onPlay} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gold-500 py-2.5 text-[13px] font-bold text-ink-950 hover:bg-gold-400">
              <Play size={14} fill="currentColor" /> Xem kênh
            </button>
            <button
              onClick={share}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-[13px] font-semibold text-chalk-200 hover:bg-white/10"
            >
              <Share2 size={14} /> {copied ? 'Đã chép' : 'Chia sẻ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
