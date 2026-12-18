/**
 * Video Bilibili (bilibili.tv + bilibili.com) qua cầu nối `bilibili-bridge`.
 *
 * Cầu nối giữ cookie đăng nhập; trình duyệt chỉ giữ một mã phiên ngẫu nhiên (sid)
 * và gửi kèm mỗi request qua header X-Bili-Sid.
 */
import { getBridgeBase } from './bili'

export type BiliSite = 'tv' | 'cn'

export const SITE_NAME: Record<BiliSite, string> = { tv: 'bilibili.tv', cn: 'bilibili.com' }

export type BiliCard = {
  site: BiliSite
  kind: 'ugc' | 'ogv'
  id: string
  ep: string
  title: string
  cover: string
  author: string
  authorId: string
  duration: string
  views: string
  badge: string
  /** Thời điểm đăng (ms), 0 nếu không rõ */
  ts?: number
}

export type BiliChannel = { site: BiliSite; id: string; name: string; face: string; sign: string; fans: string }
export type BiliUser = { id: string; name: string; face: string; vip?: boolean }
export type BiliPart = { id: string; title: string; cover?: string }

export type BiliDetail = {
  site: BiliSite
  kind: 'ugc' | 'ogv'
  id: string
  title: string
  desc: string
  cover: string
  author: { id: string; name: string; face: string }
  date?: string
  views?: string
  parts: BiliPart[]
  current: string
  url: string
}

export type BiliRep = {
  id: string
  kind: 'video' | 'audio'
  qn: number
  label: string
  url: string
  bandwidth: number
  codecs: string
  width?: number
  height?: number
}

export type BiliPlay = {
  duration: number
  video: BiliRep[]
  audio: BiliRep[]
  mp4: { url: string; backups?: string[]; label: string }[]
  locked: string[]
}

/** Thứ cần mở: video UGC, phim/anime (season + tập), hoặc video bilibili.com (BV + phần). */
export type BiliTarget = {
  site: BiliSite
  kind: 'ugc' | 'ogv'
  id: string
  ep?: string
  p?: number
  /** Thông tin từ thẻ vừa bấm — dùng khi cầu nối không lấy được */
  title?: string
  cover?: string
  author?: string
  authorId?: string
}

export type Page<T> = {
  items: T[]
  hasMore: boolean
  cursor?: string
  channels?: BiliChannel[]
  info?: BiliChannel | null
  updated?: string
}

export type HomeRow = { key: string; title: string; items: BiliCard[]; hasMore: boolean }

export class BiliError extends Error {
  status: number
  code: number
  constructor(message: string, status = 0, code = -1) {
    super(message)
    this.status = status
    this.code = code
  }
  get needLogin() {
    return this.status === 401 || this.code === -101
  }
}

// ---------------------------------------------------------------------------
// Mã phiên trình duyệt
// ---------------------------------------------------------------------------
const LS_SID = 'songtv.biliSid'

export function getSid(): string {
  try {
    const v = localStorage.getItem(LS_SID)
    if (v && /^[a-f0-9]{32}$/.test(v)) return v
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    const sid = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(LS_SID, sid)
    return sid
  } catch {
    return ''
  }
}

// ---------------------------------------------------------------------------
// Gọi cầu nối
// ---------------------------------------------------------------------------
type Params = Record<string, string | number | undefined | null>

function qs(params: Params = {}) {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, String(v))
  const s = u.toString()
  return s ? `?${s}` : ''
}

async function call<T>(path: string, params?: Params, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${getBridgeBase()}/${path}${qs(params)}`, {
      ...init,
      headers: { accept: 'application/json', 'x-bili-sid': getSid(), ...(init?.headers || {}) },
    })
  } catch {
    throw new BiliError('Không gọi được cầu nối — kiểm tra địa chỉ cầu nối ở trên.', 0)
  }
  const json = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: T } | null
  if (!json) {
    throw new BiliError(
      res.status === 404 || res.status === 403
        ? 'Cầu nối chưa có tính năng video — cập nhật server.js mới trên VPS.'
        : `Cầu nối trả lỗi HTTP ${res.status}`,
      res.status,
    )
  }
  if (!res.ok || json.code !== 0) {
    const msg = json.message || `Lỗi ${res.status}`
    throw new BiliError(/path not allowed/.test(msg) ? 'Cầu nối chưa có tính năng video — cập nhật server.js mới trên VPS.' : msg, res.status, json.code ?? -1)
  }
  return json.data as T
}

const post = <T>(path: string, body: unknown) =>
  call<T>(path, undefined, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export const biliApi = {
  me: (site: BiliSite, check = false) =>
    call<{ login: boolean; user?: BiliUser; expired?: boolean }>(`${site}/me`, { check: check ? 1 : undefined }),
  loginQr: (site: BiliSite) => call<{ url: string; key: string; hint?: string }>(`${site}/login/qr`),
  loginPoll: (site: BiliSite, key: string) =>
    call<{ status: 'waiting' | 'scanned' | 'expired' | 'ok' | 'error'; user?: BiliUser; message?: string }>(
      `${site}/login/poll`,
      { key },
    ),
  loginCookie: (site: BiliSite, cookie: string) => post<{ login: boolean; user: BiliUser }>(`${site}/login/cookie`, { cookie }),
  logout: (site: BiliSite) => post<{ login: boolean }>(`${site}/logout`, {}),

  home: () => call<{ rows: HomeRow[]; errors: string[] }>('tv/home'),
  row: (key: string, pn = 1) => call<Page<BiliCard>>('tv/row', { key, pn }),
  /** mids: kênh theo dõi lưu trong SóngTV (gộp với kênh theo dõi trên tài khoản Bilibili nếu có). */
  feed: (pn = 1, refresh = false, mids: string[] = []) =>
    call<Page<BiliCard>>('tv/feed', { pn, refresh: refresh ? 1 : undefined, mids: mids.length ? mids.join(',') : undefined }),
  search: (site: BiliSite, q: string, pn = 1) => call<Page<BiliCard>>(`${site}/search`, { q, pn }),
  following: (site: BiliSite, cursor?: string) => call<Page<BiliChannel>>(`${site}/following`, { cursor }),
  channel: (site: BiliSite, mid: string, pn = 1) => call<Page<BiliCard>>(`${site}/channel`, { mid, pn }),
  resolve: (url: string) => call<{ url: string }>('resolve', { url }),

  detail: (t: BiliTarget) =>
    call<BiliDetail>(
      `${t.site}/video`,
      t.site === 'cn' ? { id: t.id, p: t.p } : t.kind === 'ugc' ? { aid: t.id } : { season: t.id, ep: t.ep },
    ),
  play: (site: BiliSite, params: Params) => call<BiliPlay>(`${site}/play`, params),
}

/** Tham số chọn luồng phát cho 1 phần/tập của video. */
export function playParams(d: BiliDetail, partId: string): Params {
  if (d.site === 'cn') return { id: d.id, cid: partId }
  return d.kind === 'ogv' ? { ep: partId } : { aid: partId }
}

function absolute(u: string) {
  return new URL(u, location.href).toString()
}

/** Địa chỉ MPD mà dash.js sẽ tải (video luôn đi qua cầu nối). */
export function mpdUrl(site: BiliSite, params: Params) {
  return absolute(`${getBridgeBase()}/${site}/mpd${qs({ ...params, sid: getSid() })}`)
}

/** Trang kiểm tra từng bước của cầu nối cho 1 video (mở khi video không phát được). */
export function diagUrl(site: BiliSite, params: Params) {
  return absolute(`${getBridgeBase()}/${site}/diag${qs({ ...params, sid: getSid() })}`)
}

/** "3 giờ trước", "2 ngày trước"… */
export function timeAgo(ts?: number): string {
  if (!ts) return ''
  const s = Math.max(0, (Date.now() - ts) / 1000)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} phút trước`
  if (s < 86400) return `${Math.round(s / 3600)} giờ trước`
  if (s < 30 * 86400) return `${Math.round(s / 86400)} ngày trước`
  return new Date(ts).toLocaleDateString('vi-VN')
}

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Link 1 file trên CDN Bilibili, đi qua cầu nối. */
export function streamUrl(site: BiliSite, url: string) {
  return absolute(`${getBridgeBase()}/${site}/stream?u=${b64url(url)}`)
}

// ---------------------------------------------------------------------------
// Nhận link
// ---------------------------------------------------------------------------
export type ParsedLink = { target: BiliTarget } | { live: number } | { short: string } | null

/**
 * Nhận các kiểu link:
 *  bilibili.tv/vi/video/4801913947167232, bilibili.tv/vi/play/1002/12, bilibili.tv/play/1002
 *  bilibili.com/video/BV1xx411c7mD?p=2, m.bilibili.com/video/av170001, BV1xx411c7mD, av170001
 *  live.bilibili.com/123, b23.tv/xxxx, bili.im/xxxx
 */
export function parseBiliLink(text: string): ParsedLink {
  const t = text.trim()
  if (!t) return null
  const bare = t.match(/^(BV[0-9A-Za-z]{10})$/) || t.match(/^(av\d+)$/i)
  if (bare) return { target: { site: 'cn', kind: 'ugc', id: bare[1] } }

  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  const isHost = (h: string) => host === h || host.endsWith(`.${h}`)

  if (isHost('bilibili.tv') || isHost('biliintl.com')) {
    const v = u.pathname.match(/\/video\/(\d+)/)
    if (v) return { target: { site: 'tv', kind: 'ugc', id: v[1] } }
    const p = u.pathname.match(/\/play\/(\d+)(?:\/(\d+))?/)
    if (p) return { target: { site: 'tv', kind: 'ogv', id: p[1], ep: p[2] } }
    return null
  }
  if (isHost('live.bilibili.com')) {
    const m = u.pathname.match(/\/(?:blanc\/)?(\d{2,})/)
    return m ? { live: Number(m[1]) } : null
  }
  if (isHost('bilibili.com')) {
    const m = u.pathname.match(/\/video\/(BV[0-9A-Za-z]{10}|av\d+)/i)
    if (m) {
      const p = Number(u.searchParams.get('p')) || undefined
      return { target: { site: 'cn', kind: 'ugc', id: /^av/i.test(m[1]) ? m[1].toLowerCase() : m[1], p } }
    }
    return null
  }
  if (['b23.tv', 'bili.im', 'bili2233.cn', 'bili22.cn', 'bili33.cn'].some(isHost)) return { short: u.toString() }
  return null
}

/** Trông giống link/mã video hơn là từ khoá tìm kiếm. */
export function looksLikeLink(text: string) {
  const t = text.trim()
  return /^https?:\/\//i.test(t) || /^(BV[0-9A-Za-z]{10}|av\d+)$/i.test(t) || /(bilibili\.(tv|com)|b23\.tv|bili\.im)\//i.test(t)
}

export const cardTarget = (c: BiliCard): BiliTarget => ({
  site: c.site,
  kind: c.kind,
  id: c.id,
  ep: c.ep || undefined,
  title: c.title,
  cover: c.cover,
  author: c.author,
  authorId: c.authorId,
})

/** Các hàng video Bilibili (khớp ROWS của cầu nối) — người dùng đổi thứ tự / ẩn ở Cài đặt. */
export const BILI_ROWS = [
  { id: 'feed', label: 'Mới từ kênh bạn theo dõi' },
  { id: 'recommend', label: 'Đề xuất cho bạn' },
  { id: 'timeline', label: 'Anime mới cập nhật' },
  { id: 'kw:lồng tiếng', label: 'Phim lồng tiếng' },
  { id: 'kw:phim ngắn', label: 'Phim ngắn' },
  { id: 'kw:vietsub', label: 'Vietsub' },
  { id: 'kw:hoạt hình', label: 'Hoạt hình' },
  { id: 'kw:hài hước', label: 'Hài hước' },
  { id: 'kw:âm nhạc', label: 'Âm nhạc' },
]

/** Mục "đang xem dở" → thẻ video để hiện trong hàng Xem tiếp. */
export function resumeCard(e: { kind: 'ugc' | 'ogv'; id: string; ep: string; title: string; cover: string; author: string; p: number; d: number }): BiliCard {
  const fmt = (ms: number) => {
    const t = Math.floor(ms / 1000)
    const h = Math.floor(t / 3600)
    const m = Math.floor((t % 3600) / 60)
    const s = t % 60
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
  }
  return {
    site: 'tv',
    kind: e.kind,
    id: e.id,
    ep: e.ep || '',
    title: e.title,
    cover: e.cover,
    author: e.author,
    authorId: '',
    duration: e.d ? `${fmt(e.p)} / ${fmt(e.d)}` : fmt(e.p),
    views: '',
    badge: 'Xem tiếp',
  }
}
