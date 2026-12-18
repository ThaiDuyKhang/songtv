import { useSyncExternalStore } from 'react'
import type { Channel } from './types'

const KEY = {
  fav: 'songtv.fav.v1',
  recent: 'songtv.recent.v1',
  custom: 'songtv.custom.v1',
  settings: 'songtv.settings.v1',
}

export interface Settings {
  nsfw: boolean
}

interface State {
  fav: Channel[]
  recent: Channel[]
  custom: Channel[]
  settings: Settings
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* hết dung lượng thì thôi */
  }
}

let state: State = {
  fav: read<Channel[]>(KEY.fav, []),
  recent: read<Channel[]>(KEY.recent, []),
  custom: read<Channel[]>(KEY.custom, []),
  settings: read<Settings>(KEY.settings, { nsfw: false }),
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const snapshot = () => state

export const useStore = () => useSyncExternalStore(subscribe, snapshot, snapshot)

export const isFav = (id: string) => state.fav.some((c) => c.id === id)

export function toggleFav(ch: Channel) {
  const on = isFav(ch.id)
  state = { ...state, fav: on ? state.fav.filter((c) => c.id !== ch.id) : [ch, ...state.fav].slice(0, 400) }
  write(KEY.fav, state.fav)
  emit()
}

export function pushRecent(ch: Channel) {
  const rest = state.recent.filter((c) => c.id !== ch.id)
  state = { ...state, recent: [ch, ...rest].slice(0, 40) }
  write(KEY.recent, state.recent)
  emit()
}

/** Thay cả danh sách (khi nhận từ tài khoản SóngTV). */
export function replaceFav(list: Channel[]) {
  state = { ...state, fav: Array.isArray(list) ? list.slice(0, 400) : [] }
  write(KEY.fav, state.fav)
  emit()
}

export function replaceRecent(list: Channel[]) {
  state = { ...state, recent: Array.isArray(list) ? list.slice(0, 40) : [] }
  write(KEY.recent, state.recent)
  emit()
}

export const subscribeStore = subscribe
export const getStore = snapshot

export function addCustom(channels: Channel[]) {
  const ids = new Set(state.custom.map((c) => c.id))
  const merged = [...channels.filter((c) => !ids.has(c.id)), ...state.custom].slice(0, 5000)
  state = { ...state, custom: merged }
  write(KEY.custom, merged)
  emit()
  return merged.length
}

export function removeCustom(id: string) {
  state = { ...state, custom: state.custom.filter((c) => c.id !== id) }
  write(KEY.custom, state.custom)
  emit()
}

export function clearCustom() {
  state = { ...state, custom: [] }
  write(KEY.custom, state.custom)
  emit()
}

export function setSettings(patch: Partial<Settings>) {
  state = { ...state, settings: { ...state.settings, ...patch } }
  write(KEY.settings, state.settings)
  emit()
}
