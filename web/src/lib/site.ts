/**
 * Thương hiệu, meta, SEO của web — lưu trên cầu nối (GET/POST /site), sửa ở Cài đặt bằng tài khoản quản trị.
 * Áp vào giao diện (tên, logo, màu) và <head> khi web chạy; Worker Cloudflare chèn sẵn cho Google / Facebook / Zalo.
 */
import { useSyncExternalStore } from 'react'
import { getBridgeBase } from './bili'

export type SiteConfig = {
  name: string
  nameAccent: string
  tagline: string
  title: string
  description: string
  keywords: string
  siteUrl: string
  logo: string
  favicon: string
  ogImage: string
  themeColor: string
  googleVerification: string
  bingVerification: string
  robots: string
  /** Hero trang chủ: both | tv | movies */
  heroMode: string
  /** Ảnh dọc: cover (phủ kín khung) | poster (nền mờ + poster bên phải) */
  heroFit: string
  heroZoom: string
  heroInterval: string
  heroCount: string
  /** Hàng Bilibili được lấy (cách nhau dấu phẩy); rỗng = chỉ kênh đang theo dõi */
  biliRows: string
  biliSearch: string
  /** Phim ngắn PineDrama: 1 bật / 0 tắt */
  pineDrama: string
  /** Lịch phát sóng: 1 bật / 0 tắt */
  epg: string
}
export const SITE_DEFAULTS: SiteConfig = {
  name: 'Sóng',
  nameAccent: 'TV',
  tagline: '',
  title: document.title || 'SóngTV',
  description: '',
  keywords: '',
  siteUrl: '',
  logo: '',
  favicon: '',
  ogImage: '',
  themeColor: '#05070e',
  googleVerification: '',
  bingVerification: '',
  robots: 'index, follow',
  heroMode: 'both',
  heroFit: 'cover',
  heroZoom: '1',
  heroInterval: '8',
  heroCount: '10',
  biliRows: 'recommend,timeline,kw:lồng tiếng,kw:phim ngắn,kw:vietsub,kw:hoạt hình,kw:hài hước,kw:âm nhạc',
  biliSearch: '1',
  pineDrama: '1',
  epg: '1',
}

const LS = 'songtv.site'
let site: SiteConfig = (() => {
  try {
    return { ...SITE_DEFAULTS, ...JSON.parse(localStorage.getItem(LS) || '{}') }
  } catch {
    return { ...SITE_DEFAULTS }
  }
})()
let canEdit = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export const useSite = () => useSyncExternalStore(subscribe, () => site)
let editSnap = { canEdit }
export const useSiteEditable = () => useSyncExternalStore(subscribe, () => editSnap)

/** Ảnh tải lên cầu nối có dạng /site/file/… → đổi thành địa chỉ đầy đủ. */
export function siteAsset(u: string): string {
  return u && u.startsWith('/site/file/') ? getBridgeBase() + u : u
}

function token() {
  try {
    return localStorage.getItem('songtv.acc.token') || ''
  } catch {
    return ''
  }
}

function setMeta(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!value) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.content = value
}
function setLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!href) return
  if (!el) {
    el = document.createElement('link')
    el.rel = rel
    document.head.appendChild(el)
  }
  el.removeAttribute('type')
  el.href = href
}

export function applySite(s: SiteConfig) {
  if (s.title) document.title = s.title
  setMeta('name', 'description', s.description)
  setMeta('name', 'keywords', s.keywords)
  setMeta('name', 'theme-color', s.themeColor)
  setMeta('property', 'og:title', s.title)
  setMeta('property', 'og:description', s.description)
  setMeta('property', 'og:image', siteAsset(s.ogImage))
  setMeta('name', 'twitter:title', s.title)
  setMeta('name', 'twitter:description', s.description)
  if (s.favicon) {
    setLink('icon', siteAsset(s.favicon))
    setLink('apple-touch-icon', siteAsset(s.favicon))
  }
}

function set(s: SiteConfig, edit: boolean) {
  site = s
  canEdit = edit
  editSnap = { canEdit }
  try {
    localStorage.setItem(LS, JSON.stringify(s))
  } catch {
    /* bỏ qua */
  }
  applySite(s)
  emit()
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const t = token()
  const res = await fetch(getBridgeBase() + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const j = (await res.json().catch(() => null)) as { code: number; message?: string; data: T } | null
  if (!j || j.code !== 0) throw new Error(j?.message || `HTTP ${res.status}`)
  return j.data
}

/** Tải cấu hình từ cầu nối (gọi lúc mở web và khi đăng nhập / đăng xuất). */
export async function loadSite() {
  try {
    const d = await call<SiteConfig & { canEdit?: boolean }>('/site')
    const { canEdit: edit, ...rest } = d
    set({ ...SITE_DEFAULTS, ...rest }, !!edit)
  } catch {
    applySite(site)
  }
}

export async function saveSite(patch: Partial<SiteConfig>) {
  const d = await call<SiteConfig>('/site', patch)
  set({ ...SITE_DEFAULTS, ...d }, true)
}

/** Tải ảnh (logo / favicon / ảnh chia sẻ) lên cầu nối, trả về đường dẫn để lưu vào cấu hình. */
export async function uploadSiteImage(kind: 'logo' | 'favicon' | 'og', file: File): Promise<string> {
  if (file.size > 1024 * 1024) throw new Error('Ảnh tối đa 1 MB')
  const data = await new Promise<string>((ok, fail) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => fail(new Error('Không đọc được ảnh'))
    r.readAsDataURL(file)
  })
  const d = await call<{ url: string }>('/site/upload', { name: kind, data })
  return d.url
}

export const brandName = (s: SiteConfig) => `${s.name}${s.nameAccent}` || 'SóngTV'
