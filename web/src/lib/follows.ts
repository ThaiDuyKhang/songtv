/**
 * Kênh Bilibili theo dõi lưu trong SóngTV (không cần đăng nhập Bilibili, đồng bộ qua tài khoản SóngTV).
 */
import { useSyncExternalStore } from 'react'

export type Follow = { id: string; name: string; face: string }

const LS = 'songtv.follows.v1'
const listeners = new Set<() => void>()
let list: Follow[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(LS) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
})()

function save() {
  try {
    localStorage.setItem(LS, JSON.stringify(list))
  } catch {
    /* hết chỗ */
  }
  listeners.forEach((f) => f())
}

export const getFollows = () => list
export const isFollowing = (id: string) => list.some((f) => f.id === id)

export function toggleFollow(f: Follow) {
  list = isFollowing(f.id) ? list.filter((x) => x.id !== f.id) : [{ id: f.id, name: f.name, face: f.face }, ...list].slice(0, 300)
  save()
}

/** Thay cả danh sách (khi nhận từ tài khoản). */
export function setFollows(v: Follow[]) {
  list = Array.isArray(v) ? v.filter((x) => x && x.id) : []
  save()
}

export const subscribeFollows = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export const useFollows = () => useSyncExternalStore(subscribeFollows, getFollows)
