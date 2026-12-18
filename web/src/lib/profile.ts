/** Hồ sơ tài khoản (ảnh đại diện) — lưu trong máy và đồng bộ theo tài khoản (khoá "profile"). */
import { useSyncExternalStore } from 'react'

export type Profile = { avatar?: string }
const LS = 'songtv.profile'
let profile: Profile = (() => {
  try {
    return JSON.parse(localStorage.getItem(LS) || '{}') as Profile
  } catch {
    return {}
  }
})()
const subs = new Set<() => void>()

export const getProfile = () => profile
export function subscribeProfile(f: () => void) {
  subs.add(f)
  return () => subs.delete(f)
}
export function setProfile(p: Profile) {
  profile = { ...p }
  try {
    localStorage.setItem(LS, JSON.stringify(profile))
  } catch {
    /* bỏ qua */
  }
  subs.forEach((f) => f())
}
export const setAvatar = (avatar: string) => setProfile({ ...profile, avatar })
export const useProfile = () => useSyncExternalStore(subscribeProfile, getProfile)
