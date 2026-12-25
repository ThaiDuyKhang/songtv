/** Lịch phát sóng (EPG) qua cầu nối (/epg/*). Khớp theo mã kênh + tên kênh của AnTV. */
import { getBridgeBase } from './bili'

export type EpgProg = { start: number; stop: number; title: string; desc: string; cat: string }
export type EpgNow = { now: EpgProg | null; next: EpgProg | null }

async function get<T>(path: string): Promise<T> {
  const r = await fetch(getBridgeBase() + path)
  const j = (await r.json().catch(() => null)) as { code: number; message?: string; data: T } | null
  if (!j || j.code !== 0) throw new Error(j?.message || `HTTP ${r.status}`)
  return j.data
}

/** múi giờ của máy, tính bằng phút lệch so với UTC (VN = 420) */
export const tzOffset = () => -new Date().getTimezoneOffset()

export const epgApi = {
  /** chương trình đang chiếu + kế tiếp cho nhiều kênh một lần */
  now: (chans: { id: string; name: string }[]) => {
    const ids = chans.map((c) => c.id).join(',')
    const names = chans.map((c) => c.name).join('|')
    return get<Record<string, EpgNow>>(`/epg/now?ids=${encodeURIComponent(ids)}&names=${encodeURIComponent(names)}`)
  },
  /** lịch cả ngày của một kênh (date = YYYY-MM-DD theo giờ VN) */
  day: (id: string, name: string, date: string) =>
    get<{ id: string; hasEpg: boolean; items: EpgProg[] }>(
      `/epg/day?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}&date=${date}&tzoff=${tzOffset()}`,
    ),
  status: () => get<{ channels: number; at: number; running: boolean; error: string; sources: { url: string; ok: boolean; progs: number; error: string }[]; configured: string[] }>(`/epg/status`),
}

export const fmtClock = (ms: number) =>
  new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

/** YYYY-MM-DD theo giờ địa phương */
export const dayKey = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const dayLabel = (d: Date) => {
  const today = dayKey(new Date())
  const tm = new Date(Date.now() + 86400e3)
  if (dayKey(d) === today) return 'Hôm nay'
  if (dayKey(d) === dayKey(tm)) return 'Ngày mai'
  return d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })
}
