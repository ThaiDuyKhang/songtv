/** Phim ngắn PineDrama qua cầu nối (/pd/*). Tập đang xem lưu trong máy + đồng bộ theo tài khoản (khoá "pdresume"). */
import { useSyncExternalStore } from 'react'
import { getBridgeBase } from './bili'

export type PdItem = {
  id: string
  title: string
  cover: string
  episodes: number
  views: number
  categories: string
  tags: string[]
  desc: string
  hot: boolean
  isNew: boolean
  channel: string
  /** số tập đang xem được (link miễn phí) */
  free?: number
  /** danh sách số tập đang xem được */
  freeEps?: number[]
}
export type PdTab = 'new' | 'free' | 'top'

export type PdPage = { items: PdItem[]; cursor?: string; page?: number; hasMore: boolean }

async function get<T>(path: string): Promise<T> {
  const r = await fetch(getBridgeBase() + path)
  const j = (await r.json().catch(() => null)) as { code: number; message?: string; data: T } | null
  if (!j || j.code !== 0) throw new Error(j?.message || `HTTP ${r.status}`)
  return j.data
}

export const pdApi = {
  list: (tab: PdTab, cursor = '1') => get<PdPage>(`/pd/list?tab=${tab}&cursor=${encodeURIComponent(cursor)}`),
  search: (q: string, page = 1) => get<PdPage>(`/pd/search?q=${encodeURIComponent(q)}&page=${page}`),
  detail: (id: string) => get<PdItem>(`/pd/detail?id=${encodeURIComponent(id)}`),
  /** Link phát của tập (cầu nối chuyển hướng tới luồng HLS/MP4 đã ký) */
  playUrl: (id: string, ep: number) => `${getBridgeBase()}/pd/play?id=${encodeURIComponent(id)}&ep=${ep}`,
}

export const fmtViews = (v: number) =>
  v >= 1e9 ? `${(v / 1e9).toFixed(1).replace('.', ',')} tỷ` : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')} tr` : v >= 1e3 ? `${Math.round(v / 1e3)} N` : String(v || '')

// ------------------------------------------------------------ tập đang xem
export type PdResume = { id: string; title: string; cover: string; episodes: number; ep: number; p: number; t: number }
const LS = 'songtv.pdresume'
let map: Record<string, PdResume> = (() => {
  try {
    return JSON.parse(localStorage.getItem(LS) || '{}') || {}
  } catch {
    return {}
  }
})()
let snap = Object.values(map).sort((a, b) => b.t - a.t)
const subs = new Set<() => void>()
function emit() {
  snap = Object.values(map).sort((a, b) => b.t - a.t)
  try {
    localStorage.setItem(LS, JSON.stringify(map))
  } catch {
    /* bỏ qua */
  }
  subs.forEach((f) => f())
}
export const getPdResume = () => map
export function subscribePdResume(f: () => void) {
  subs.add(f)
  return () => subs.delete(f)
}
export function setPdResume(m: Record<string, PdResume>) {
  map = m && typeof m === 'object' ? m : {}
  emit()
}
export function savePdResume(r: Omit<PdResume, 't'>) {
  map = { ...map, [r.id]: { ...r, t: Date.now() } }
  const keys = Object.keys(map)
  if (keys.length > 200) for (const k of Object.values(map).sort((a, b) => a.t - b.t).slice(0, keys.length - 200)) delete map[k.id]
  emit()
}
export const usePdContinue = () => useSyncExternalStore(subscribePdResume, () => snap)
