'use strict'
/**
 * bilibili.tv (Bstation — bản quốc tế, có tiếng Việt).
 *
 * API: https://api.bilibili.tv/intl/gateway/web/...
 *   tìm kiếm      /web/v2/search_v2
 *   trang chủ     /web/v2/home/recommend
 *   video UGC     /web/v2/ugc/play/info
 *   phim/anime    /web/v2/ogv/play/season_info + /web/v2/ogv/play/episodes
 *   luồng phát    /web/playurl  (DASH: hình và tiếng tách riêng)
 *   tài khoản     /web/v2/user, /web/v2/user/following/list, /web/v2/user/archives
 * Đăng nhập QR: https://passport.bilibili.tv/x/intl/passport-login/qrcode/auth/{url,fetch}
 */
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { getJSON, request, UpstreamError, cookieToObj, objToCookie } = require('./http')
const session = require('./session')
const { stripHtml, img, duration, count, str, pick, preferAvc, mapLimit, toTs } = require('./common')

const SITE = 'tv'
const API = 'https://api.bilibili.tv/intl/gateway'
const PASSPORT = 'https://passport.bilibili.tv/x/intl/passport-login'
const REFERER = 'https://www.bilibili.tv/'
const HEADERS = { Referer: REFERER, Origin: 'https://www.bilibili.tv' }
const LOGIN_CODES = new Set([-101, -403, 10004004, 10004005, 10023006])

function locale(q) {
  return /^[a-z]{2}_[A-Z]{2}$/.test(q.lang || '') ? q.lang : 'vi_VN'
}

/**
 * Cookie mà chính trang bilibili.tv đặt cho trình duyệt (buvid3, ngôn ngữ…).
 * Thiếu chúng thì một số danh sách (đề xuất trang chủ…) trả lỗi như chưa đăng nhập.
 */
let base = { at: 0, cookie: {} }
async function baseCookie() {
  if (base.cookie.buvid3 && Date.now() - base.at < 12 * 3600 * 1000) return base.cookie
  let c = {}
  try {
    const r = await request('https://www.bilibili.tv/vi', {
      headers: { Accept: 'text/html,application/xhtml+xml', Referer: REFERER },
      maxBytes: 256 * 1024,
    })
    c = { ...r.cookies }
  } catch {
    /* tự tạo bên dưới */
  }
  if (!c.buvid3) c.buvid3 = `${crypto.randomUUID()}${String(Date.now() % 100000).padStart(5, '0')}infoc`
  c['bstar-web-lang'] = 'vi'
  base = { at: Date.now(), cookie: c }
  return c
}

async function cookieFor(ctx, override) {
  const b = await baseCookie()
  const sess = override == null ? session.get(ctx.sid, SITE)?.cookie : override
  return objToCookie({ ...b, ...cookieToObj(sess) })
}

// ---------------------------------------------------------------------------
// Bộ nhớ tạm dùng chung cho mọi người dùng (lưu cả xuống ổ đĩa): người sau mở trùng video / tìm trùng thì lấy ra ngay,
// không gọi Bilibili. Bị Bilibili chặn (HTTP 412) thì chỉ nghỉ đúng loại yêu cầu đó và trả bản đã lưu (cũ tới 3 ngày).
// ---------------------------------------------------------------------------
const CACHE_FILE = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'tv-cache.json')
const MIN = 60 * 1000
const TTL = {
  '/web/v2/search_v2': 30 * MIN,
  '/web/v2/home/recommend': 30 * MIN,
  '/web/v2/ogv/timeline': 60 * MIN,
  '/web/v2/ugc/play/info': 24 * 60 * MIN,
  '/web/v2/ogv/play/season_info': 24 * 60 * MIN,
  '/web/v2/ogv/play/episodes': 6 * 60 * MIN,
  '/web/playurl': 25 * MIN, // link CDN có hạn dùng vài giờ
  '/web/v2/user/archives': 30 * MIN,
}
const STALE_MAX = 3 * 24 * 60 * MIN
const store = new Map() // key -> { at, data }
let dirty = false
try {
  const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'))
  for (const [k, v] of Object.entries(raw)) if (Date.now() - v.at < STALE_MAX) store.set(k, v)
} catch {
  /* chưa có */
}
setInterval(() => {
  if (!dirty) return
  dirty = false
  try {
    for (const [k, v] of store) if (Date.now() - v.at > STALE_MAX) store.delete(k)
    while (store.size > 8000) store.delete(store.keys().next().value)
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true })
    fs.writeFileSync(CACHE_FILE, JSON.stringify(Object.fromEntries(store)))
  } catch {
    /* bỏ qua */
  }
}, 60 * 1000).unref()

const blockedUntil = new Map() // path -> ms
const isBlock = (e) => /HTTP 412|HTTP 429|-412|-352/.test(String(e && e.message)) || e?.code === -412 || e?.code === -352
function blockedError(p) {
  const s = Math.max(1, Math.ceil(((blockedUntil.get(p) || 0) - Date.now()) / 1000))
  return new UpstreamError(`Bilibili đang tạm chặn máy chủ vì nhiều yêu cầu, thử lại sau khoảng ${s} giây`, 429, -412)
}
/** Còn đang bị chặn loại yêu cầu này? (bảng tin dùng để bỏ bớt bước không cần) */
const isBlocked = (p) => Date.now() < (blockedUntil.get(p) || 0)

async function api(path, params, ctx) {
  const ttl = TTL[path]
  const logged = !!session.get(ctx.sid, SITE)
  // link phát phụ thuộc đăng nhập (chất lượng cao / VIP) → tách bộ nhớ theo có / không đăng nhập
  const key = ttl ? `${path}?${new URLSearchParams({ l: locale(ctx.query), ...params, ...(path === '/web/playurl' && logged ? { _u: ctx.sid } : {}) })}` : ''
  const hit = key ? store.get(key) : null
  if (hit && Date.now() - hit.at < ttl) return hit.data
  if (isBlocked(path)) {
    if (hit) return hit.data
    throw blockedError(path)
  }
  try {
    const data = await apiFetch(path, params, ctx)
    if (key) {
      store.set(key, { at: Date.now(), data })
      dirty = true
    }
    return data
  } catch (e) {
    if (hit && (e.status === 429 || e.status >= 500)) return hit.data // Bilibili lỗi / chặn → dùng bản cũ
    throw e
  }
}

async function apiFetch(path, params, ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'web', ...params })
  const get = async () =>
    getJSON(`${API}${path}?${qs}`, {
      headers: { ...HEADERS, 'Accept-Language': 'vi-VN,vi;q=0.9' },
      cookie: await cookieFor(ctx),
    })
  let json
  try {
    ;({ json } = await get())
    if (json.code === -412 || json.code === -352) throw Object.assign(new Error('-412'), { code: json.code })
  } catch (e) {
    if (!isBlock(e)) throw e
    // thử lại 1 lần với buvid mới sau một nhịp
    base.at = 0
    await new Promise((r) => setTimeout(r, 1200))
    try {
      ;({ json } = await get())
      if (json.code === -412 || json.code === -352) throw Object.assign(new Error('-412'), { code: json.code })
    } catch (e2) {
      if (!isBlock(e2)) throw e2
      // chỉ nghỉ loại yêu cầu bị chặn (bảng tin bị chặn thì xem video vẫn chạy)
      blockedUntil.set(path, Date.now() + 90 * 1000)
      throw blockedError(path)
    }
  }
  if (json.code === 0) return json.data || {}
  if (LOGIN_CODES.has(json.code)) {
    const logged = !!session.get(ctx.sid, SITE)
    throw new UpstreamError(
      logged
        ? `bilibili.tv từ chối yêu cầu này (mã ${json.code}${json.message ? `: ${json.message}` : ''})`
        : 'Cần đăng nhập bilibili.tv',
      logged ? 403 : 401,
      logged ? json.code : -101,
    )
  }
  if (json.code === 10004001) throw new UpstreamError('Nội dung bị chặn theo khu vực', 451, json.code)
  throw new UpstreamError(json.message || `bilibili.tv code ${json.code}`, 502, json.code)
}

// ---------------------------------------------------------------------------
// Chuẩn hoá dữ liệu
// ---------------------------------------------------------------------------
function author(it) {
  const a = it.author && typeof it.author === 'object' ? it.author : it.uploader || it.up || it.owner || {}
  return {
    name: stripHtml(pick(typeof it.author === 'string' ? it.author : undefined, a.name, a.nickname, a.uname, it.nickname, it.uname) || ''),
    id: str(pick(a.mid, it.mid, it.author_mid)),
    face: img(pick(a.face, a.avatar, it.face)),
  }
}

function card(it) {
  if (!it || typeof it !== 'object') return null
  const aid = str(pick(it.aid, it.oid, it.avid))
  const season = str(pick(it.season_id, it.seasonId))
  const ep = str(pick(it.episode_id, it.ep_id))
  if (!aid && !season) return null
  const a = author(it)
  return {
    site: SITE,
    kind: aid ? 'ugc' : 'ogv',
    id: aid || season,
    ep: aid ? '' : ep,
    title: stripHtml(pick(it.title, it.title_display, it.name) || ''),
    cover: img(pick(it.cover, it.horizontal_cover, it.vertical_cover, it.pic)),
    author: a.name,
    authorId: a.id,
    duration: duration(pick(it.duration, it.length)),
    views: count(pick(it.view, it.views, it.play, it.view_count)),
    badge: stripHtml([it.index_show, it.badge].find((x) => typeof x === 'string' && x) || ''),
    ts: toTs(pick(it.pub_date, it.pubdate, it.ctime, it.publish_time, it.pub_time, it.formatted_pub_date, it.release_time)),
  }
}

/** Danh sách thẻ nằm trong module tìm kiếm / trang: items, data.items, cards… */
function moduleItems(mod) {
  if (!mod || typeof mod !== 'object') return []
  for (const v of [mod.items, mod.cards, mod.data?.items, mod.data?.cards, mod.data]) if (Array.isArray(v)) return v
  return []
}

function channel(it) {
  if (!it || typeof it !== 'object') return null
  const id = str(pick(it.mid, it.uid))
  if (!id) return null
  return {
    site: SITE,
    id,
    name: stripHtml(pick(it.nickname, it.name, it.uname, it.title) || `UID ${id}`),
    face: img(pick(it.face, it.avatar, it.cover)),
    sign: stripHtml(pick(it.sign, it.desc, it.introduction) || ''),
    fans: count(pick(it.fans, it.follower, it.fans_count)),
  }
}

const cards = (list) => (Array.isArray(list) ? list.map(card).filter(Boolean) : [])

// ---------------------------------------------------------------------------
// Duyệt / tìm kiếm
// ---------------------------------------------------------------------------
async function searchCore(q, pn, ctx) {
  const ps = 20
  const data = await api('/web/v2/search_v2', { keyword: q, pn, ps, highlight: 0, qid: '', sort: 0, duration_type: 0 }, ctx)
  const items = []
  const channels = []
  const seen = new Set()
  for (const mod of data.modules || []) {
    for (const it of moduleItems(mod)) {
      const c = card(it)
      if (c) {
        const k = `${c.kind}:${c.id}`
        if (!seen.has(k)) {
          seen.add(k)
          items.push(c)
        }
        continue
      }
      const ch = channel(it)
      if (ch && !seen.has(`ch:${ch.id}`)) {
        seen.add(`ch:${ch.id}`)
        channels.push(ch)
      }
    }
  }
  const more = data.has_next ?? data.has_more
  return { items, channels, hasMore: more == null ? items.length >= ps / 2 : !!more }
}

async function search(ctx) {
  if (require('./site').get().biliSearch === '0') throw new UpstreamError('Quản trị đã tắt tìm kiếm Bilibili', 403)
  const q = String(ctx.query.q || '').trim()
  if (!q) return { items: [], channels: [], hasMore: false }
  return searchCore(q, Number(ctx.query.pn) || 1, ctx)
}

// ---------------------------------------------------------------------------
// Trang chủ: nhiều hàng (đề xuất, anime mới, theo chủ đề tiếng Việt)
// ---------------------------------------------------------------------------
const ROWS = [
  { key: 'recommend', title: 'Đề xuất cho bạn' },
  { key: 'timeline', title: 'Anime mới cập nhật' },
  { key: 'kw:lồng tiếng', title: 'Phim lồng tiếng' },
  { key: 'kw:phim ngắn', title: 'Phim ngắn' },
  { key: 'kw:vietsub', title: 'Vietsub' },
  { key: 'kw:hoạt hình', title: 'Hoạt hình' },
  { key: 'kw:hài hước', title: 'Hài hước' },
  { key: 'kw:âm nhạc', title: 'Âm nhạc' },
]

/** Hàng quản trị cho phép lấy từ Bilibili (Cài đặt → Nội dung Bilibili). Tắt hết = chỉ kênh đang theo dõi. */
function rowEnabled(key) {
  const raw = require('./site').get().biliRows
  const on = String(raw ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  return on.includes(key) || (key.startsWith('kw:') && on.includes('kw:*'))
}

async function rowItems(key, pn, ctx) {
  // quản trị đã tắt hàng này → không gọi Bilibili
  if (!rowEnabled(key)) return { items: [], hasMore: false }
  if (key === 'recommend') {
    const data = await api('/web/v2/home/recommend', { pn, ps: 24 }, ctx)
    const items = cards(data.cards || data.items || data.list)
    return { items, hasMore: items.length > 0 }
  }
  if (key === 'timeline') {
    const data = await api('/web/v2/ogv/timeline', {}, ctx)
    const seen = new Set()
    const items = []
    for (const day of data.items || data.days || []) {
      for (const c of moduleItems(day)) {
        const x = card(c)
        if (x && !seen.has(x.id)) {
          seen.add(x.id)
          items.push(x)
        }
      }
    }
    return { items, hasMore: false }
  }
  if (key.startsWith('kw:')) {
    const r = await searchCore(key.slice(3), pn, ctx)
    return { items: r.items, hasMore: r.hasMore }
  }
  throw new UpstreamError('Không có hàng này', 404)
}

async function home(ctx) {
  const rows = await Promise.all(
    ROWS.filter((r) => rowEnabled(r.key)).map(async (r) => {
      try {
        const x = await rowItems(r.key, 1, ctx)
        return { ...r, items: x.items.slice(0, 24), hasMore: x.hasMore || x.items.length > 24 }
      } catch (e) {
        return { ...r, items: [], error: `${e.message}` }
      }
    }),
  )
  return {
    rows: rows.filter((r) => r.items.length).map(({ error, ...r }) => r),
    errors: rows.filter((r) => r.error).map((r) => `${r.title}: ${r.error}`),
  }
}

async function row(ctx) {
  const key = String(ctx.query.key || '')
  const pn = Number(ctx.query.pn) || 1
  const r = await rowItems(key, pn, ctx)
  return { items: r.items, hasMore: r.hasMore, title: ROWS.find((x) => x.key === key)?.title || '' }
}

// ---------------------------------------------------------------------------
// Chi tiết video / phim
// ---------------------------------------------------------------------------
async function video(ctx) {
  const { aid, season, ep } = ctx.query
  if (aid) {
    if (!/^\d+$/.test(aid)) throw new UpstreamError('aid không hợp lệ', 400)
    let arc = {}
    try {
      const d = await api('/web/v2/ugc/play/info', { aid }, ctx)
      arc = d.archive || d.video || d || {}
    } catch (e) {
      if (e.status === 401 || e.status === 451) throw e
      arc = {} // vẫn cho phát dù không lấy được tiêu đề
    }
    const a = author(arc)
    const title = stripHtml(pick(arc.title, arc.title_display) || `Video ${aid}`)
    return {
      site: SITE,
      kind: 'ugc',
      id: aid,
      title,
      desc: stripHtml(arc.desc || ''),
      cover: img(arc.cover),
      author: { id: a.id, name: a.name, face: a.face },
      date: str(arc.formatted_pub_date || arc.pub_date || ''),
      parts: [{ id: aid, title }],
      current: aid,
      url: `https://www.bilibili.tv/vi/video/${aid}`,
    }
  }

  if (!/^\d+$/.test(season || '') && !/^\d+$/.test(ep || '')) throw new UpstreamError('Thiếu aid hoặc season/ep', 400)
  let info = {}
  let parts = []
  if (season) {
    const [si, eps] = await Promise.all([
      api('/web/v2/ogv/play/season_info', { season_id: season }, ctx).catch(() => ({})),
      api('/web/v2/ogv/play/episodes', { season_id: season }, ctx).catch(() => ({})),
    ])
    info = si.season || si || {}
    let n = 0
    for (const sec of eps.sections || []) {
      for (const e of sec.episodes || []) {
        n += 1
        parts.push({
          id: str(e.episode_id || e.ep_id),
          title: stripHtml(pick(e.title_display, e.short_title_display, e.title) || `Tập ${n}`),
          cover: img(e.cover),
        })
      }
    }
  }
  if (!parts.length && ep) parts = [{ id: String(ep), title: `Tập ${ep}` }]
  const current = ep && parts.some((p) => p.id === String(ep)) ? String(ep) : parts[0]?.id || ''
  return {
    site: SITE,
    kind: 'ogv',
    id: String(season || ''),
    title: stripHtml(pick(info.title, info.season_title) || 'Bilibili'),
    desc: stripHtml(pick(info.description, info.evaluate) || ''),
    cover: img(pick(info.horizontal_cover, info.cover, info.vertical_cover)),
    author: { id: '', name: 'Bilibili', face: '' },
    parts,
    current,
    url: season ? `https://www.bilibili.tv/vi/play/${season}${current ? `/${current}` : ''}` : '',
  }
}

/** Luồng phát đã chuẩn hoá: { duration, video[], audio[], locked[] } */
async function play(ctx) {
  const { aid, season } = ctx.query
  let { ep } = ctx.query
  // Chỉ có mã phim (season) → lấy tập đầu tiên (app Android mở phim từ trang chủ)
  if (!ep && !aid && /^\d+$/.test(season || '')) ep = (await video(ctx)).current
  const params = { qn: 112, type: 0, device: 'wap', tf: 0, fnval: 16, fnver: 0 }
  if (/^\d+$/.test(ep || '')) params.ep_id = ep
  else if (/^\d+$/.test(aid || '')) params.aid = aid
  else throw new UpstreamError('Thiếu aid hoặc ep', 400)

  const data = await api('/web/playurl', params, ctx)
  const pu = data.playurl || data
  const video = []
  const locked = []
  for (const v of pu.video || []) {
    const r = v.video_resource || {}
    const info = v.stream_info || {}
    const qn = Number(pick(info.quality, r.quality)) || 0
    const label = stripHtml(info.desc_words || (r.height ? `${r.height}P` : `Q${qn}`))
    if (!r.url && !(r.backup_url || []).length) {
      locked.push(label + (info.need_vip ? ' · VIP' : info.need_login ? ' · cần đăng nhập' : ''))
      continue
    }
    const sb = r.segment_base || {}
    video.push({
      id: `q${qn}`,
      kind: 'video',
      qn,
      label,
      url: r.url || r.backup_url[0],
      backups: (r.backup_url || []).filter((u) => u && u !== r.url),
      bandwidth: Number(r.bandwidth) || 0,
      codecs: r.codecs || '',
      width: Number(r.width) || 0,
      height: Number(r.height) || 0,
      fps: r.frame_rate || '',
      init: sb.initialization || (sb.range ? sb.range : ''),
      index: sb.index_range || '',
    })
  }
  const audio = []
  for (const a of pu.audio_resource || []) {
    if (!a.url && !(a.backup_url || []).length) continue
    const sb = a.segment_base || {}
    audio.push({
      id: `a${a.quality || audio.length}`,
      kind: 'audio',
      qn: Number(a.quality) || 0,
      label: `${Math.round((Number(a.bandwidth) || 0) / 1000)}k`,
      url: a.url || a.backup_url[0],
      backups: (a.backup_url || []).filter((u) => u && u !== a.url),
      bandwidth: Number(a.bandwidth) || 0,
      codecs: a.codecs || 'mp4a.40.2',
      init: sb.initialization || (sb.range ? sb.range : ''),
      index: sb.index_range || '',
    })
  }
  audio.sort((x, y) => y.bandwidth - x.bandwidth)
  if (!video.length) {
    if (locked.length) throw new UpstreamError(`Video cần đăng nhập/VIP (${locked.join(', ')})`, 401, -101)
    throw new UpstreamError('bilibili.tv không trả về luồng phát (có thể bị chặn khu vực)', 404)
  }
  return {
    duration: (Number(pu.duration) || 0) / 1000,
    video: preferAvc(video),
    audio,
    mp4: [],
    locked,
  }
}

// ---------------------------------------------------------------------------
// Tài khoản
// ---------------------------------------------------------------------------
async function fetchUser(cookie, ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'web' })
  const { json } = await getJSON(`${API}/web/v2/user?${qs}`, { headers: HEADERS, cookie: await cookieFor(ctx, cookie) })
  const d = json.data || {}
  const logged = json.code === 0 && (d.is_login === true || (d.mid && d.mid !== '0'))
  if (!logged) return null
  return {
    id: str(d.mid),
    name: stripHtml(pick(d.nickname, d.uname, d.name, d.user_name) || `UID ${d.mid}`),
    face: img(pick(d.face, d.avatar)),
  }
}

async function me(ctx) {
  const sess = session.get(ctx.sid, SITE)
  if (!sess) return { login: false }
  if (ctx.query.check !== '1' && sess.user) return { login: true, user: sess.user }
  const user = await fetchUser(sess.cookie, ctx)
  if (!user) {
    session.clear(ctx.sid, SITE)
    return { login: false, expired: true }
  }
  session.set(ctx.sid, SITE, { ...sess, user })
  return { login: true, user }
}

async function saveLogin(ctx, cookieObj) {
  const cookie = objToCookie(cookieObj)
  const user = await fetchUser(cookie, ctx)
  if (!user) throw new UpstreamError('Cookie không đăng nhập được bilibili.tv (hết hạn hoặc sai)', 401, -101)
  session.set(ctx.sid, SITE, { cookie, user })
  return user
}

async function loginQr(ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'tv' })
  const { json } = await getJSON(`${PASSPORT}/qrcode/auth/url?${qs}`, { headers: HEADERS })
  const url = json.data?.qr_url
  const key = url ? new URL(url).searchParams.get('ticket') : ''
  if (json.code !== 0 || !url || !key) throw new UpstreamError(json.message || 'Không lấy được mã QR bilibili.tv')
  return { url, key, hint: 'Mở app Bilibili (Bstation) trên điện thoại → quét mã' }
}

async function loginPoll(ctx) {
  const key = String(ctx.query.key || '')
  if (!key) throw new UpstreamError('Thiếu key', 400)
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'tv', ticket: key })
  const { json, cookies } = await getJSON(`${PASSPORT}/qrcode/auth/fetch?${qs}`, { headers: HEADERS })
  if (json.code === 10018101) return { status: 'waiting' }
  if (json.code === 10018102 && !json.data) return { status: 'scanned' }
  if (json.code === 10018100) return { status: 'expired' }
  if (json.code !== 0) throw new UpstreamError(json.message || `QR code ${json.code}`)
  const jar = { ...cookies }
  for (const c of json.data?.cookie_info?.cookies || []) if (c?.name && c?.value) jar[c.name] = c.value
  if (!jar.SESSDATA) {
    return { status: 'error', message: 'Đã quét nhưng bilibili.tv không trả cookie — dùng cách "Dán cookie".' }
  }
  const user = await saveLogin(ctx, jar)
  return { status: 'ok', user }
}

async function loginCookie(ctx) {
  const raw = String(ctx.body?.cookie || '').trim()
  if (!raw) throw new UpstreamError('Chưa dán cookie', 400)
  const obj = raw.includes('=') ? cookieToObj(raw) : { SESSDATA: raw }
  if (!obj.SESSDATA) throw new UpstreamError('Cookie phải có SESSDATA', 400)
  const user = await saveLogin(ctx, obj)
  return { login: true, user }
}

async function logout(ctx) {
  session.clear(ctx.sid, SITE)
  return { login: false }
}

async function myMid(ctx) {
  const r = await me(ctx)
  if (!r.login) throw new UpstreamError('Cần đăng nhập bilibili.tv', 401, -101)
  return r.user.id
}

async function following(ctx) {
  const mid = await myMid(ctx)
  const data = await api('/web/v2/user/following/list', { mid, ps: 20, cursor: String(ctx.query.cursor || '0') }, ctx)
  const items = (data.followings || data.list || []).map(channel).filter(Boolean)
  const next = data.cursor == null ? '' : String(data.cursor)
  return { items, cursor: next, hasMore: !!data.has_more && !!next }
}

/** Video của một kênh (trang pn) — qua bộ nhớ tạm chung 30 phút. */
const archives = (mid, pn, ctx) => api('/web/v2/user/archives', { mid, pn, ps: 20 }, ctx)

async function channelVideos(ctx) {
  const mid = String(ctx.query.mid || '')
  if (!/^\d+$/.test(mid)) throw new UpstreamError('mid không hợp lệ', 400)
  const pn = Number(ctx.query.pn) || 1
  const data = await archives(mid, pn, ctx)
  const list = data.cards || data.archives || data.list || []
  const items = cards(list)
  let info = null
  if (pn === 1) {
    const first = list.find((c) => c && c.author)
    if (first) info = channel({ ...first.author, mid })
  }
  return { info, items, hasMore: data.has_next == null ? items.length >= 20 : !!data.has_next }
}

// ---------------------------------------------------------------------------
// Bảng tin: video mới nhất từ các kênh đang theo dõi
// ---------------------------------------------------------------------------
const pubCache = new Map() // aid -> ms
const feedCache = new Map() // sid -> { at, items, channels }
const FEED_PAGE = 30

async function pubTs(aid, ctx) {
  if (pubCache.has(aid)) return pubCache.get(aid)
  let ts = 0
  try {
    const d = await api('/web/v2/ugc/play/info', { aid }, ctx)
    const a = d.archive || d.video || d
    ts = toTs(pick(a.formatted_pub_date, a.pub_date, a.pubdate, a.ctime, a.publish_time))
  } catch {
    return 0 // lỗi / bị chặn: không lưu, lần sau hỏi lại
  }
  if (pubCache.size > 20000) pubCache.clear()
  pubCache.set(aid, ts)
  return ts
}

async function allFollowings(mid, ctx) {
  const list = []
  let cursor = '0'
  for (let i = 0; i < 5; i++) {
    const d = await api('/web/v2/user/following/list', { mid, ps: 20, cursor }, ctx)
    list.push(...(d.followings || d.list || []).map(channel).filter(Boolean))
    if (!d.has_more || d.cursor == null || String(d.cursor) === cursor) break
    cursor = String(d.cursor)
  }
  return list.slice(0, 80)
}

/**
 * Bảng tin từ các kênh: kênh theo dõi trên tài khoản Bilibili (nếu đã đăng nhập)
 * + kênh theo dõi lưu trong tài khoản SóngTV (?mids=1,2,3 — không cần đăng nhập Bilibili).
 */
async function buildFeed(ctx) {
  const extra = String(ctx.query.mids || '')
    .split(',')
    .filter((x) => /^\d{1,20}$/.test(x))
    .slice(0, 150)
    .map((id) => ({ id, name: '' }))
  let chans = []
  try {
    chans = await allFollowings(await myMid(ctx), ctx)
  } catch (e) {
    if (!extra.length) throw e
  }
  const known = new Set(chans.map((c) => String(c.id)))
  for (const c of extra) if (!known.has(c.id)) chans.push(c)
  // chỉ kênh đang theo dõi, tối đa 30 kênh (mỗi kênh 1 yêu cầu, có bộ nhớ tạm 30 phút)
  chans = chans.slice(0, 30)
  const per = await mapLimit(chans, 3, async (ch) => {
    try {
      const d = await archives(ch.id, 1, ctx)
      const list = (d.cards || d.archives || d.list || []).map(card).filter((c) => c && c.kind === 'ugc')
      if (!ch.name && list[0]?.author) ch.name = list[0].author
      return list.slice(0, 12).map((c, i) => ({ ...c, author: c.author || ch.name, authorId: c.authorId || ch.id, _rank: i }))
    } catch {
      return []
    }
  })
  const all = per.flat()
  // Không hỏi ngày đăng từng video nữa (mỗi video 1 yêu cầu → dễ bị Bilibili chặn):
  // video có ngày thì xếp theo ngày, không có thì xen kẽ theo thứ tự mới → cũ của từng kênh
  for (const c of all) if (!c.ts && c.id && pubCache.has(c.id)) c.ts = pubCache.get(c.id)
  const seen = new Set()
  const items = all
    .filter((c) => c.ts || c._rank < 6)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0) || a._rank - b._rank)
    .filter((c) => (seen.has(c.id) ? false : seen.add(c.id)))
    .map(({ _rank, ...c }) => ({ ...c, date: c.ts ? new Date(c.ts).toISOString() : '' }))
  return { items, channels: chans }
}

async function feed(ctx) {
  const key = `${ctx.sid || 'anon'}|${String(ctx.query.mids || '').slice(0, 2000)}`
  let hit = feedCache.get(key)
  if (!hit || ctx.query.refresh === '1' || Date.now() - hit.at > 30 * 60 * 1000) {
    try {
      const fresh = { at: Date.now(), ...(await buildFeed(ctx)) }
      // đang bị chặn mà danh sách mới rỗng → giữ bản cũ
      if (!(hit && !fresh.items.length && isBlocked('/web/v2/user/archives'))) hit = fresh
    } catch (e) {
      if (!hit) throw e
    }
    if (feedCache.size > 500) feedCache.clear()
    feedCache.set(key, hit)
  }
  const pn = Math.max(1, Number(ctx.query.pn) || 1)
  const items = hit.items.slice((pn - 1) * FEED_PAGE, pn * FEED_PAGE)
  return {
    items,
    hasMore: pn * FEED_PAGE < hit.items.length,
    cursor: String(pn + 1),
    channels: pn === 1 ? hit.channels : undefined,
    updated: new Date(hit.at).toISOString(),
  }
}

module.exports = {
  SITE,
  REFERER,
  api,
  handlers: {
    home,
    row,
    feed,
    search,
    video,
    play,
    me,
    'login/qr': loginQr,
    'login/poll': loginPoll,
    'login/cookie': loginCookie,
    logout,
    following,
    channel: channelVideos,
  },
}
