/**
 * Vị trí đang xem dở của video Bilibili (đồng bộ qua tài khoản SóngTV, dùng chung với app Android).
 * Khoá: "ugc:<aid>" hoặc "ogv:<season>:<ep>". p = 0 nghĩa là đã xem hết / không cần xem tiếp.
 */
import { useSyncExternalStore } from 'react'

export type ResumeEntry = {
  p: number
  d: number
  t: number
  title: string
  cover: string
  author: string
  kind: 'ugc' | 'ogv'
  id: string
  ep: string
}

const LS = 'songtv.resume.v1'
const listeners = new Set<() => void>()
let map: Record<string, ResumeEntry> = (() => {
  try {
    return JSON.parse(localStorage.getItem(LS) || '{}') || {}
  } catch {
    return {}
  }
})()

function save() {
  try {
    localStorage.setItem(LS, JSON.stringify(map))
  } catch {
    /* hết chỗ */
  }
  listeners.forEach((f) => f())
}

export const resumeKey = (kind: 'ugc' | 'ogv', id: string, ep = '') => (kind === 'ogv' && ep ? `ogv:${id}:${ep}` : `${kind}:${id}`)

export function getResume(key: string): ResumeEntry | undefined {
  const e = map[key]
  return e && e.p > 0 ? e : undefined
}

/** Lưu vị trí (ms). Mới xem < 10 giây hoặc gần hết thì đánh dấu không cần xem tiếp. */
export function saveResume(key: string, e: Omit<ResumeEntry, 't'>) {
  const done = e.d > 0 && (e.d - e.p < 30_000 || e.p > e.d * 0.97)
  const p = e.p < 10_000 || done ? 0 : Math.round(e.p)
  const cur = map[key]
  if (cur && cur.p === p && p === 0) return
  map = { ...map, [key]: { ...e, p, t: Date.now() } }
  const keys = Object.keys(map)
  if (keys.length > 300) {
    const keep = keys.sort((a, b) => map[b].t - map[a].t).slice(0, 300)
    map = Object.fromEntries(keep.map((k) => [k, map[k]]))
  }
  save()
}

export const getResumeMap = () => map

/** Gộp dữ liệu từ tài khoản: mục nào sửa sau thì thắng. */
export function mergeResume(remote: Record<string, ResumeEntry>) {
  let changed = false
  const next = { ...map }
  for (const [k, e] of Object.entries(remote || {})) {
    if (!e || typeof e !== 'object') continue
    if (!next[k] || (e.t || 0) > (next[k].t || 0)) {
      next[k] = e
      changed = true
    }
  }
  if (changed) {
    map = next
    save()
  }
}

export const subscribeResume = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Danh sách đang xem dở, mới nhất trước. */
export function useContinue(): ResumeEntry[] {
  const m = useSyncExternalStore(subscribeResume, getResumeMap)
  return Object.values(m)
    .filter((e) => e.p > 0)
    .sort((a, b) => b.t - a.t)
    .slice(0, 30)
}
