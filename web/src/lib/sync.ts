/**
 * Tài khoản SóngTV: đăng nhập trên cầu nối, đồng bộ dữ liệu giữa web / điện thoại / TV.
 * Mỗi khoá có thời điểm sửa (t); bên nào sửa sau thì thắng (riêng "resume" gộp từng video).
 */
import { getPdResume, setPdResume, subscribePdResume, type PdResume } from './pinedrama'
import { getBiliFavs, setBiliFavs, subscribeBiliFavs, type BiliFav } from './biliFav'
import { getProfile, setProfile, subscribeProfile, type Profile } from './profile'
import { useSyncExternalStore } from 'react'
import { getBridgeBase } from './bili'
import { getStore, replaceFav, replaceRecent, subscribeStore } from './store'
import { getAllLayout, setAllLayout, subscribeLayout } from './layout'
import { getFollows, setFollows, subscribeFollows } from './follows'
import { getResumeMap, mergeResume, subscribeResume, type ResumeEntry } from './resume'
import type { Channel } from './types'

const LS_TOKEN = 'songtv.acc.token'
const LS_USER = 'songtv.acc.user'
const LS_T = 'songtv.sync.t'
const LS_LAST = 'songtv.sync.last'

type Key = 'fav' | 'recent' | 'resume' | 'follows' | 'layout.web' | 'profile' | 'bfav' | 'pdresume'
const KEYS: Key[] = ['fav', 'recent', 'resume', 'follows', 'layout.web', 'profile', 'bfav', 'pdresume']
type Item = { v: unknown; t: number }

function ls(key: string) {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
function lsSet(key: string, v: string) {
  try {
    if (v) localStorage.setItem(key, v)
    else localStorage.removeItem(key)
  } catch {
    /* bỏ qua */
  }
}

const times: Partial<Record<Key, number>> = (() => {
  try {
    return JSON.parse(ls(LS_T) || '{}')
  } catch {
    return {}
  }
})()

export type SyncStatus = { user: string; state: 'off' | 'idle' | 'syncing' | 'error'; message: string; last: number }
let status: SyncStatus = { user: ls(LS_USER), state: ls(LS_TOKEN) ? 'idle' : 'off', message: '', last: Number(ls(LS_LAST)) || 0 }
const listeners = new Set<() => void>()
function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p }
  listeners.forEach((f) => f())
}
export const useSync = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => status,
  )

// ---------------------------------------------------------------- dữ liệu cục bộ
function getLocal(k: Key): unknown {
  switch (k) {
    case 'fav':
      return getStore().fav
    case 'recent':
      return getStore().recent
    case 'resume':
      return getResumeMap()
    case 'follows':
      return getFollows()
    case 'layout.web':
      return getAllLayout()
    case 'profile':
      return getProfile()
    case 'bfav':
      return getBiliFavs()
    case 'pdresume':
      return getPdResume()
  }
}

let applying = false
function applyRemote(items: Record<string, Item>) {
  applying = true
  try {
    for (const k of KEYS) {
      const it = items[k]
      if (!it) continue
      if (k === 'resume') {
        mergeResume((it.v || {}) as Record<string, ResumeEntry>)
        times.resume = Math.max(times.resume || 0, it.t || 0)
        continue
      }
      if ((it.t || 0) <= (times[k] || 0)) continue
      if (k === 'fav') replaceFav((it.v as Channel[]) || [])
      else if (k === 'recent') replaceRecent((it.v as Channel[]) || [])
      else if (k === 'follows') setFollows((it.v as never) || [])
      else if (k === 'layout.web') setAllLayout((it.v as never) || {})
      else if (k === 'profile') setProfile((it.v as Profile) || {})
      else if (k === 'bfav') setBiliFavs((it.v as BiliFav[]) || [])
      else if (k === 'pdresume') setPdResume((it.v as Record<string, PdResume>) || {})
      times[k] = it.t
    }
    lsSet(LS_T, JSON.stringify(times))
  } finally {
    applying = false
  }
}

// ---------------------------------------------------------------- gọi cầu nối
async function call<T>(path: string, body?: unknown, retried = false): Promise<T> {
  const base = getBridgeBase()
  if (!base) throw new Error('Chưa có địa chỉ cầu nối (Cài đặt → Cầu nối dữ liệu)')
  const token = ls(LS_TOKEN)
  const r = await fetch(`${base}/acc/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = await r.json().catch(() => null)
  if (!j) throw new Error(r.status === 404 ? 'Cầu nối chưa có tính năng tài khoản — cập nhật cầu nối trên VPS' : `Lỗi HTTP ${r.status}`)
  if (j.code !== 0) {
    if (r.status === 401 && token && path !== 'login') {
      // cầu nối vừa cập nhật / khởi động lại có thể trả 401 nhầm trong vài giây → thử lại 1 lần rồi mới đăng xuất
      if (!retried) {
        await new Promise((ok) => setTimeout(ok, 3000))
        return call<T>(path, body, true)
      }
      lsSet(LS_TOKEN, '')
      setStatus({ state: 'off', user: '', message: 'Phiên đăng nhập đã hết, đăng nhập lại' })
    }
    throw new Error(j.message || 'Lỗi')
  }
  return j.data as T
}

// ---------------------------------------------------------------- đồng bộ
const dirty = new Set<Key>()
let timer = 0

function markDirty(k: Key) {
  if (applying) return
  times[k] = Date.now()
  lsSet(LS_T, JSON.stringify(times))
  if (!ls(LS_TOKEN)) return
  dirty.add(k)
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void push(), 2500)
}

/** Gửi các khoá đã sửa (hoặc tất cả) lên, nhận lại bản đã gộp. */
export async function push(all = false) {
  if (!ls(LS_TOKEN)) return
  const keys = all ? KEYS : [...dirty]
  dirty.clear()
  if (!keys.length) return
  const items: Record<string, Item> = {}
  for (const k of keys) items[k] = { v: getLocal(k), t: times[k] || 1 }
  setStatus({ state: 'syncing', message: '' })
  try {
    const d = await call<{ items: Record<string, Item> }>('state', { items })
    applyRemote(d.items)
    const now = Date.now()
    lsSet(LS_LAST, String(now))
    setStatus({ state: 'idle', last: now })
  } catch (e) {
    keys.forEach((k) => dirty.add(k))
    setStatus({ state: 'error', message: e instanceof Error ? e.message : String(e) })
  }
}

/** Lấy dữ liệu từ tài khoản về rồi gửi phần máy này mới hơn. */
export async function syncNow() {
  if (!ls(LS_TOKEN)) return
  setStatus({ state: 'syncing', message: '' })
  try {
    const d = await call<{ username: string; items: Record<string, Item> }>('state')
    applyRemote(d.items)
    // khoá máy này sửa sau (hoặc tài khoản chưa có) → gửi lên
    for (const k of KEYS) {
      const remote = d.items[k]
      if (k === 'resume' || !remote || (times[k] || 0) > (remote.t || 0)) dirty.add(k)
    }
    await push()
    setStatus({ state: 'idle', user: d.username, last: Date.now() })
  } catch (e) {
    setStatus({ state: ls(LS_TOKEN) ? 'error' : 'off', message: e instanceof Error ? e.message : String(e) })
  }
}

export async function signIn(username: string, password: string, create: boolean) {
  const d = await call<{ token: string; username: string }>(create ? 'register' : 'login', { username, password })
  lsSet(LS_TOKEN, d.token)
  lsSet(LS_USER, d.username)
  setStatus({ user: d.username, state: 'idle', message: '' })
  // dữ liệu có sẵn trên máy này chưa từng sửa (t=0) vẫn được gửi lên nếu tài khoản chưa có
  await syncNow()
}

export async function signOut() {
  try {
    await call('logout', {})
  } catch {
    /* vẫn đăng xuất ở máy này */
  }
  lsSet(LS_TOKEN, '')
  lsSet(LS_USER, '')
  // ảnh đại diện thuộc tài khoản: bỏ ở máy này để tài khoản sau không nhận nhầm
  applying = true
  setProfile({})
  applying = false
  times.profile = 0
  lsSet(LS_T, JSON.stringify(times))
  setStatus({ user: '', state: 'off', message: '' })
}

// ---------------------------------------------------------------- theo dõi thay đổi
let started = false
export function startSync() {
  if (started) return
  started = true
  let prev = getStore()
  subscribeStore(() => {
    const s = getStore()
    if (s.fav !== prev.fav) markDirty('fav')
    if (s.recent !== prev.recent) markDirty('recent')
    prev = s
  })
  subscribeLayout(() => markDirty('layout.web'))
  subscribeProfile(() => markDirty('profile'))
  subscribeBiliFavs(() => markDirty('bfav'))
  subscribePdResume(() => markDirty('pdresume'))
  subscribeFollows(() => markDirty('follows'))
  subscribeResume(() => markDirty('resume'))
  void syncNow()
  // quay lại tab / mở lại app → lấy dữ liệu mới từ thiết bị khác
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
}
