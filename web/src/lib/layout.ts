/**
 * Thứ tự + ẩn/hiện các mục do người dùng tự chọn (lưu trong trình duyệt).
 *  - home: các khối của Trang chủ
 *  - nav: các mục thanh bên / thanh dưới
 *  - bili: các hàng video ở trang Bilibili và khối Bilibili trên Trang chủ
 *  - biliChannels: thứ tự kênh Bilibili đang theo dõi
 */
import { useSyncExternalStore } from 'react'

export type LayoutKey = 'home' | 'nav' | 'bili' | 'biliChannels'
export type LayoutEntry = { id: string; hidden?: boolean }

const LS = 'songtv.layout'
const listeners = new Set<() => void>()

function load(): Partial<Record<LayoutKey, LayoutEntry[]>> {
  try {
    const v = JSON.parse(localStorage.getItem(LS) || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

let state = load()

function save() {
  try {
    localStorage.setItem(LS, JSON.stringify(state))
  } catch {
    /* trình duyệt chặn lưu — vẫn dùng được trong phiên này */
  }
  listeners.forEach((f) => f())
}

export function getLayout(key: LayoutKey): LayoutEntry[] {
  return state[key] || []
}

export function setLayout(key: LayoutKey, entries: LayoutEntry[]) {
  state = { ...state, [key]: entries }
  save()
}

export function resetLayout(key: LayoutKey) {
  const next = { ...state }
  delete next[key]
  state = next
  save()
}

/**
 * Xếp danh sách theo thứ tự đã lưu. Mục chưa có trong thứ tự đã lưu (mục mới) giữ chỗ theo thứ tự gốc,
 * chèn ngay sau mục đứng trước nó trong danh sách gốc. Mặc định bỏ mục bị ẩn.
 */
export function arrange<T>(key: LayoutKey, items: T[], id: (t: T) => string, includeHidden = false): T[] {
  const saved = getLayout(key)
  if (!saved.length) return items
  const pos = new Map(saved.map((e, i) => [e.id, i]))
  const hidden = new Set(saved.filter((e) => e.hidden).map((e) => e.id))
  // Gán "điểm" cho từng mục: mục đã lưu = vị trí đã lưu; mục mới = điểm của mục trước nó + 0.5
  let last = -1
  const scored = items.map((t, i) => {
    const p = pos.get(id(t))
    if (p !== undefined) last = p
    return { t, s: p !== undefined ? p : last + 0.5, i }
  })
  scored.sort((a, b) => a.s - b.s || a.i - b.i)
  return scored.map((x) => x.t).filter((t) => includeHidden || !hidden.has(id(t)))
}

export function isHidden(key: LayoutKey, id: string) {
  return getLayout(key).some((e) => e.id === id && e.hidden)
}

export const subscribeLayout = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const getAllLayout = () => state
/** Thay toàn bộ (khi nhận từ tài khoản SóngTV). */
export function setAllLayout(v: Partial<Record<LayoutKey, LayoutEntry[]>>) {
  state = v && typeof v === 'object' ? { ...v } : {}
  save()
}

/** Vẽ lại component khi thứ tự thay đổi (kể cả từ trang Cài đặt). */
export function useLayout() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => state,
  )
}

/** Các khối của Trang chủ (thứ tự mặc định) — người dùng đổi thứ tự / ẩn ở Cài đặt. */
export const HOME_SECTIONS = [
  { id: 'hero', label: 'Lời chào + kênh chính (đầu trang)' },
  { id: 'vn', label: 'Kênh Việt Nam' },
  { id: 'bili', label: 'Bilibili' },
  { id: 'pinedrama', label: 'Phim ngắn PineDrama' },
  { id: 'featured', label: 'Kênh nổi bật' },
  { id: 'countries', label: 'Theo quốc gia' },
  { id: 'categories', label: 'Thể loại' },
]
