/** Video Bilibili đã thích — lưu trong máy, đồng bộ theo tài khoản (khoá "bfav", dùng chung với app). */
import { useSyncExternalStore } from 'react'

export type BiliFav = { kind: 'ugc' | 'ogv'; id: string; ep: string; title: string; cover: string; author: string; t: number }
const LS = 'songtv.bfav'
let list: BiliFav[] = (() => {
  try {
    return (JSON.parse(localStorage.getItem(LS) || '[]') as BiliFav[]).filter((x) => x && x.id)
  } catch {
    return []
  }
})()
const subs = new Set<() => void>()
const save = () => {
  try {
    localStorage.setItem(LS, JSON.stringify(list))
  } catch {
    /* bỏ qua */
  }
  subs.forEach((f) => f())
}

export const biliFavKey = (kind: string, id: string, ep = '') => (kind === 'ogv' && ep ? `ogv:${id}:${ep}` : `${kind}:${id}`)
const keyOf = (f: { kind: string; id: string; ep: string }) => biliFavKey(f.kind, f.id, f.ep)

export const getBiliFavs = () => list
export function subscribeBiliFavs(f: () => void) {
  subs.add(f)
  return () => subs.delete(f)
}
export function setBiliFavs(l: BiliFav[]) {
  list = (l || []).filter((x) => x && x.id)
  save()
}
export const isBiliFav = (kind: string, id: string, ep = '') => list.some((x) => keyOf(x) === biliFavKey(kind, id, ep))
export function toggleBiliFav(f: Omit<BiliFav, 't'>): boolean {
  const k = keyOf(f)
  if (list.some((x) => keyOf(x) === k)) {
    list = list.filter((x) => keyOf(x) !== k)
    save()
    return false
  }
  list = [{ ...f, t: Date.now() }, ...list].slice(0, 300)
  save()
  return true
}
export const useBiliFavs = () => useSyncExternalStore(subscribeBiliFavs, getBiliFavs)
