import type { CatalogIndex, Channel, SearchRow } from './types'
import { healthScore } from './health'

const BASE = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/catalog`

const countryCache = new Map<string, Channel[]>()
let indexPromise: Promise<CatalogIndex> | null = null
let featuredPromise: Promise<Channel[]> | null = null
let searchPromise: Promise<SearchRow[]> | null = null

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Không tải được dữ liệu (${res.status})`)
  return (await res.json()) as T
}

export function loadIndex(): Promise<CatalogIndex> {
  if (!indexPromise) indexPromise = getJSON<CatalogIndex>(`${BASE}/index.json`)
  return indexPromise
}

export function loadFeatured(): Promise<Channel[]> {
  if (!featuredPromise) featuredPromise = getJSON<Channel[]>(`${BASE}/featured.json`)
  return featuredPromise
}

export function loadSearchRows(): Promise<SearchRow[]> {
  if (!searchPromise) searchPromise = getJSON<SearchRow[]>(`${BASE}/search.json`)
  return searchPromise
}

/** Bảng tra logo kênh (id -> url), tải lười khi mở ô tìm kiếm. */
let logosPromise: Promise<Record<string, string>> | null = null
export function loadLogos(): Promise<Record<string, string>> {
  if (!logosPromise) logosPromise = getJSON<Record<string, string>>(`${BASE}/logos.json`)
  return logosPromise
}

export async function loadCountry(code: string): Promise<Channel[]> {
  const hit = countryCache.get(code)
  if (hit) return hit
  const rows = await getJSON<Channel[]>(`${BASE}/c/${code}.json`)
  const clean = rows.filter((c) => c.s && c.s.length)
  countryCache.set(code, clean)
  return clean
}

export async function loadChannelsFor(codes: string[]): Promise<Channel[]> {
  const groups = await Promise.all(codes.map((c) => loadCountry(c).catch(() => [] as Channel[])))
  return groups.flat()
}

export async function findChannel(id: string, country: string): Promise<Channel | null> {
  try {
    const list = await loadCountry(country)
    return list.find((c) => c.id === id) || null
  } catch {
    return null
  }
}

/**
 * Sắp nguồn phát: nguồn vừa phát được lần trước lên đầu, nguồn vừa chết xuống cuối,
 * rồi mới xét tới loại luồng (HLS mượt nhất) và độ phân giải.
 */
export function sortStreams(ch: Channel): { u: string; q: string; r: string; a: string }[] {
  const rank = (u: string, q: string) => {
    let s = healthScore(u)
    if (/\.m3u8(\?|$)/i.test(u)) s += 100
    else if (/\.mp4(\?|$)/i.test(u)) s += 60
    else if (/\.ts(\?|$)/i.test(u)) s += 10
    if (/4k|2160/i.test(q)) s += 20
    else if (/1080/i.test(q)) s += 15
    else if (/720/i.test(q)) s += 10
    return s
  }
  const seen = new Set<string>()
  return [...ch.s]
    .filter((s) => {
      const key = s.u.trim()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => rank(b.u, b.q) - rank(a.u, a.q))
}

/** Sắc độ ổn định theo id — dùng cho nền thẻ khi kênh chưa có logo. */
export const hueFor = (id: string) => {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return h
}

export const initials = (name: string) => {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase()
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

/** Chuẩn hoá URL logo: ảnh nội bộ (logos/xxx.webp) thì ghép BASE, ảnh ngoài thì giữ nguyên. */
export const logoUrl = (l: string) => {
  if (!l) return ''
  if (/^(https?:)?\/\//i.test(l) || l.startsWith('data:')) return l
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${l.replace(/^\//, '')}`
}
