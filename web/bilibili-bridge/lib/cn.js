'use strict'
/**
 * bilibili.com (bản Trung Quốc).
 *
 *   tìm kiếm     /x/web-interface/wbi/search/type   (ký WBI + cookie buvid3)
 *   thịnh hành   /x/web-interface/popular
 *   chi tiết     /x/web-interface/view
 *   luồng phát   /x/player/wbi/playurl              (DASH fnval=4048, MP4 platform=html5)
 *   tài khoản    /x/web-interface/nav, /x/relation/followings, /x/space/wbi/arc/search,
 *                /x/v3/fav/folder/created/list-all, /x/v3/fav/resource/list, /x/v2/history/toview
 * Đăng nhập QR: https://passport.bilibili.com/x/passport-login/web/qrcode/{generate,poll}
 * Tài liệu: github.com/SocialSisterYi/bilibili-API-collect
 */
const crypto = require('node:crypto')
const { getJSON, UpstreamError, cookieToObj, objToCookie } = require('./http')
const session = require('./session')
const { stripHtml, img, duration, count, str, pick, preferAvc } = require('./common')

const SITE = 'cn'
const API = 'https://api.bilibili.com'
const PASSPORT = 'https://passport.bilibili.com'
const REFERER = 'https://www.bilibili.com/'
const HEADERS = { Referer: REFERER, Origin: 'https://www.bilibili.com' }

const QN = {
  6: '240P',
  16: '360P',
  32: '480P',
  64: '720P',
  74: '720P60',
  80: '1080P',
  100: '智能修复',
  112: '1080P+',
  116: '1080P60',
  120: '4K',
  125: 'HDR',
  126: 'Dolby Vision',
  127: '8K',
}

// ---------------------------------------------------------------------------
// buvid3 + khoá WBI (bắt buộc cho tìm kiếm / luồng phát, không thì bị -352)
// ---------------------------------------------------------------------------
let buvid = { at: 0, cookie: {} }
async function baseCookie() {
  if (Date.now() - buvid.at < 12 * 3600 * 1000 && buvid.cookie.buvid3) return buvid.cookie
  let c = {}
  try {
    const { json } = await getJSON(`${API}/x/frontend/finger/spi`, { headers: HEADERS })
    if (json.code === 0 && json.data?.b_3) c = { buvid3: json.data.b_3, buvid4: json.data.b_4 }
  } catch {
    /* tự tạo bên dưới */
  }
  if (!c.buvid3) c = { buvid3: `${crypto.randomUUID().toUpperCase()}${String(Date.now() % 100000).padStart(5, '0')}infoc` }
  c.b_nut = String(Math.floor(Date.now() / 1000))
  buvid = { at: Date.now(), cookie: c }
  return c
}

async function cookieFor(ctx) {
  const base = await baseCookie()
  const sess = session.get(ctx.sid, SITE)
  return objToCookie({ ...base, ...cookieToObj(sess?.cookie) })
}

const MIXIN = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41,
  13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34,
  44, 52,
]
let wbi = { at: 0, key: '' }
async function wbiKey(cookie) {
  if (wbi.key && Date.now() - wbi.at < 30 * 60 * 1000) return wbi.key
  // nav trả wbi_img kể cả khi chưa đăng nhập (code -101)
  const { json } = await getJSON(`${API}/x/web-interface/nav`, { headers: HEADERS, cookie })
  const w = json.data?.wbi_img || {}
  const part = (u) => String(u || '').split('/').pop().split('.')[0]
  const raw = part(w.img_url) + part(w.sub_url)
  if (raw.length < 64) throw new UpstreamError('Không lấy được khoá WBI của bilibili.com')
  wbi = { at: Date.now(), key: MIXIN.map((i) => raw[i]).join('').slice(0, 32) }
  return wbi.key
}

function signWbi(params, key) {
  const p = { ...params, wts: Math.floor(Date.now() / 1000) }
  const clean = {}
  for (const k of Object.keys(p).sort()) clean[k] = String(p[k]).replace(/[!'()*]/g, '')
  const query = new URLSearchParams(clean).toString().replace(/\+/g, '%20')
  clean.w_rid = crypto.createHash('md5').update(query + key).digest('hex')
  return clean
}

/** Tham số "dấu vân tay" mà web Bilibili gửi kèm — thiếu thì dễ bị -352. */
function dmParams() {
  const rnd = (n) => crypto.randomBytes(n).toString('base64').slice(0, -2)
  const w = 1920
  const h = 1080
  const r = Math.floor(114 * Math.random())
  const o = Math.floor(514 * Math.random())
  return {
    dm_img_list: '[]',
    dm_img_str: rnd(24),
    dm_cover_img_str: rnd(64),
    dm_img_inter: JSON.stringify({ ds: [], wh: [2 * w + 2 * h + 3 * r, 4 * w - h + r, r], of: [3 * 10 + o, 4 * 10 + 2 * o, o] }),
  }
}

async function api(path, params, ctx, { signed = false } = {}) {
  const cookie = await cookieFor(ctx)
  let p = params
  if (signed) p = signWbi(params, await wbiKey(cookie))
  const qs = new URLSearchParams(p).toString()
  const { json } = await getJSON(`${API}${path}?${qs}`, { headers: HEADERS, cookie })
  if (json.code === 0) return json.data || json.result || {}
  if (json.code === -101) throw new UpstreamError('Cần đăng nhập bilibili.com', 401, -101)
  if (json.code === -352 || json.code === -412 || json.code === -509)
    throw new UpstreamError('bilibili.com tạm chặn yêu cầu (chống bot) — thử lại sau ít phút', 429, json.code)
  if (json.code === -404 || json.code === 62002) throw new UpstreamError('Video không tồn tại hoặc đã bị ẩn', 404, json.code)
  if (json.code === -10403) throw new UpstreamError('Video giới hạn khu vực', 451, json.code)
  throw new UpstreamError(json.message || `bilibili.com code ${json.code}`, 502, json.code)
}

// ---------------------------------------------------------------------------
// Chuẩn hoá
// ---------------------------------------------------------------------------
function card(it) {
  if (!it || typeof it !== 'object') return null
  const bvid = str(pick(it.bvid, it.bv_id))
  const aid = str(pick(it.aid, it.id && it.type === 2 ? it.id : undefined))
  if (!bvid && !aid) return null
  const owner = it.owner || it.upper || {}
  return {
    site: SITE,
    kind: 'ugc',
    id: bvid || `av${aid}`,
    ep: '',
    title: stripHtml(it.title || ''),
    cover: img(pick(it.pic, it.cover)),
    author: stripHtml(pick(it.author, owner.name) || ''),
    authorId: str(pick(it.mid, owner.mid)),
    duration: duration(pick(it.duration, it.length)),
    views: count(pick(it.play, it.stat?.view, it.cnt_info?.play)),
    badge: '',
  }
}

function channel(it) {
  if (!it || typeof it !== 'object') return null
  const id = str(pick(it.mid, it.uid))
  if (!id) return null
  return {
    site: SITE,
    id,
    name: stripHtml(pick(it.uname, it.name) || `UID ${id}`),
    face: img(pick(it.face, it.upic)),
    sign: stripHtml(pick(it.sign, it.usign) || ''),
    fans: count(pick(it.fans, it.follower)),
  }
}

const cards = (list) => (Array.isArray(list) ? list.map(card).filter(Boolean) : [])

function idParams(id) {
  const s = String(id || '')
  if (/^BV[0-9A-Za-z]{10}$/.test(s)) return { bvid: s }
  const m = s.match(/^(?:av)?(\d+)$/i)
  if (m) return { aid: m[1] }
  throw new UpstreamError('Mã video không hợp lệ (cần BV... hoặc av...)', 400)
}

// ---------------------------------------------------------------------------
// Duyệt / tìm kiếm
// ---------------------------------------------------------------------------
async function home(ctx) {
  const pn = Number(ctx.query.pn) || 1
  const data = await api('/x/web-interface/popular', { pn, ps: 20 }, ctx)
  return { items: cards(data.list), hasMore: !data.no_more }
}

async function search(ctx) {
  const q = String(ctx.query.q || '').trim()
  if (!q) return { items: [], channels: [], hasMore: false }
  const pn = Number(ctx.query.pn) || 1
  const data = await api(
    '/x/web-interface/wbi/search/type',
    { search_type: 'video', keyword: q, page: pn, order: '', duration: 0, tids: 0 },
    ctx,
    { signed: true },
  )
  let channels = []
  if (pn === 1) {
    try {
      const u = await api('/x/web-interface/wbi/search/type', { search_type: 'bili_user', keyword: q, page: 1 }, ctx, {
        signed: true,
      })
      channels = (u.result || []).slice(0, 8).map(channel).filter(Boolean)
    } catch {
      channels = []
    }
  }
  return { items: cards(data.result), channels, hasMore: pn < (Number(data.numPages) || 0) }
}

// ---------------------------------------------------------------------------
// Chi tiết + luồng phát
// ---------------------------------------------------------------------------
async function video(ctx) {
  const ids = idParams(ctx.query.id)
  const d = await api('/x/web-interface/view', ids, ctx)
  const pages = (d.pages || []).map((p) => ({ id: String(p.cid), title: stripHtml(p.part || `P${p.page}`) }))
  const pIdx = Math.max(0, (Number(ctx.query.p) || 1) - 1)
  const current = pages[pIdx]?.id || pages[0]?.id || String(d.cid || '')
  return {
    site: SITE,
    kind: 'ugc',
    id: d.bvid || `av${d.aid}`,
    title: stripHtml(d.title || ''),
    desc: stripHtml(d.desc || ''),
    cover: img(d.pic),
    author: { id: str(d.owner?.mid), name: stripHtml(d.owner?.name || ''), face: img(d.owner?.face) },
    date: d.pubdate ? new Date(d.pubdate * 1000).toISOString() : '',
    views: count(d.stat?.view),
    parts: pages.length ? pages : [{ id: current, title: stripHtml(d.title || '') }],
    current,
    url: `https://www.bilibili.com/video/${d.bvid}${pIdx ? `?p=${pIdx + 1}` : ''}`,
  }
}

function dashRep(v, kind) {
  const sb = v.segment_base || v.SegmentBase || {}
  const qn = Number(v.id) || 0
  return {
    id: `${kind === 'video' ? 'q' : 'a'}${qn}`,
    kind,
    qn,
    label: kind === 'video' ? QN[qn] || `${v.height}P` : `${Math.round((Number(v.bandwidth) || 0) / 1000)}k`,
    url: v.baseUrl || v.base_url,
    backups: v.backupUrl || v.backup_url || [],
    bandwidth: Number(v.bandwidth) || 0,
    codecs: v.codecs || '',
    width: Number(v.width) || 0,
    height: Number(v.height) || 0,
    fps: v.frameRate || v.frame_rate || '',
    init: sb.initialization || sb.Initialization || '',
    index: sb.index_range || sb.indexRange || '',
  }
}

async function mp4(ids, cid, ctx) {
  const d = await api(
    '/x/player/wbi/playurl',
    { ...ids, cid, qn: 80, fnval: 1, fnver: 0, platform: 'html5', high_quality: 1, ...dmParams() },
    ctx,
    { signed: true },
  )
  return (d.durl || []).map((x, i) => ({ url: x.url, backups: x.backup_url || [], label: `${QN[d.quality] || 'MP4'}${i ? ` · phần ${i + 1}` : ''}` }))
}

async function play(ctx) {
  const ids = idParams(ctx.query.id)
  let cid = String(ctx.query.cid || '')
  if (!/^\d+$/.test(cid)) {
    const v = await api('/x/web-interface/view', ids, ctx)
    cid = String(v.cid)
  }
  if (ctx.query.mp4 === '1') {
    const list = await mp4(ids, cid, ctx)
    if (!list.length) throw new UpstreamError('Không lấy được luồng MP4', 404)
    return { duration: 0, video: [], audio: [], mp4: list, locked: [] }
  }
  const d = await api(
    '/x/player/wbi/playurl',
    { ...ids, cid, qn: 0, fnval: 4048, fnver: 0, fourk: 1, ...dmParams() },
    ctx,
    { signed: true },
  )
  const dash = d.dash
  if (!dash) {
    const list = (d.durl || []).map((x) => ({ url: x.url, backups: x.backup_url || [], label: QN[d.quality] || 'MP4' }))
    if (!list.length) throw new UpstreamError('Không có luồng phát', 404)
    return { duration: (Number(d.timelength) || 0) / 1000, video: [], audio: [], mp4: list, locked: [] }
  }
  const video = preferAvc((dash.video || []).map((v) => dashRep(v, 'video')).filter((r) => r.url))
  const audio = (dash.audio || [])
    .map((a) => dashRep(a, 'audio'))
    .filter((r) => r.url)
    .sort((a, b) => b.bandwidth - a.bandwidth)
  const have = new Set(video.map((v) => v.qn))
  const locked = (d.accept_quality || []).filter((q) => !have.has(q)).map((q) => QN[q] || String(q))
  return { duration: Number(dash.duration) || (Number(d.timelength) || 0) / 1000, video, audio, mp4: [], locked }
}

// ---------------------------------------------------------------------------
// Tài khoản
// ---------------------------------------------------------------------------
async function fetchUser(cookieStr) {
  const base = await baseCookie()
  const cookie = objToCookie({ ...base, ...cookieToObj(cookieStr) })
  const { json } = await getJSON(`${API}/x/web-interface/nav`, { headers: HEADERS, cookie })
  const d = json.data || {}
  if (json.code !== 0 || !d.isLogin) return null
  return { id: str(d.mid), name: stripHtml(d.uname || ''), face: img(d.face), vip: !!d.vipStatus }
}

async function me(ctx) {
  const sess = session.get(ctx.sid, SITE)
  if (!sess) return { login: false }
  if (ctx.query.check !== '1' && sess.user) return { login: true, user: sess.user }
  const user = await fetchUser(sess.cookie)
  if (!user) {
    session.clear(ctx.sid, SITE)
    return { login: false, expired: true }
  }
  session.set(ctx.sid, SITE, { ...sess, user })
  return { login: true, user }
}

const KEEP = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid', 'buvid3', 'buvid4']

async function saveLogin(ctx, obj) {
  const jar = {}
  for (const k of KEEP) if (obj[k]) jar[k] = obj[k]
  const cookie = objToCookie(jar)
  const user = await fetchUser(cookie)
  if (!user) throw new UpstreamError('Cookie không đăng nhập được bilibili.com (hết hạn hoặc sai)', 401, -101)
  session.set(ctx.sid, SITE, { cookie, user })
  return user
}

async function loginQr() {
  const { json } = await getJSON(`${PASSPORT}/x/passport-login/web/qrcode/generate?source=main-fe-header`, {
    headers: HEADERS,
  })
  if (json.code !== 0 || !json.data?.url) throw new UpstreamError(json.message || 'Không lấy được mã QR bilibili.com')
  return { url: json.data.url, key: json.data.qrcode_key, hint: 'Mở app Bilibili (哔哩哔哩) trên điện thoại → quét mã' }
}

async function loginPoll(ctx) {
  const key = String(ctx.query.key || '')
  if (!/^[0-9a-zA-Z]{8,64}$/.test(key)) throw new UpstreamError('key không hợp lệ', 400)
  const { json, cookies } = await getJSON(
    `${PASSPORT}/x/passport-login/web/qrcode/poll?qrcode_key=${key}&source=main-fe-header`,
    { headers: HEADERS },
  )
  const code = json.data?.code
  if (code === 86101) return { status: 'waiting' }
  if (code === 86090) return { status: 'scanned' }
  if (code === 86038) return { status: 'expired' }
  if (code !== 0) throw new UpstreamError(json.data?.message || json.message || `QR code ${code}`)
  const jar = { ...cookies }
  try {
    const u = new URL(json.data.url)
    for (const k of KEEP) if (u.searchParams.get(k)) jar[k] = u.searchParams.get(k)
  } catch {
    /* url có thể rỗng */
  }
  if (!jar.SESSDATA) return { status: 'error', message: 'Đã quét nhưng không nhận được cookie — dùng cách "Dán cookie".' }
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
  if (!r.login) throw new UpstreamError('Cần đăng nhập bilibili.com', 401, -101)
  return r.user.id
}

async function following(ctx) {
  const mid = await myMid(ctx)
  const pn = Number(ctx.query.cursor || ctx.query.pn) || 1
  const ps = 30
  const data = await api('/x/relation/followings', { vmid: mid, pn, ps, order: 'desc', order_type: '' }, ctx)
  const items = (data.list || []).map(channel).filter(Boolean)
  const total = Number(data.total) || 0
  const hasMore = total ? pn * ps < total : items.length >= ps
  return { items, cursor: String(pn + 1), hasMore }
}

async function channelVideos(ctx) {
  const mid = String(ctx.query.mid || '')
  if (!/^\d+$/.test(mid)) throw new UpstreamError('mid không hợp lệ', 400)
  const pn = Number(ctx.query.pn) || 1
  const ps = 30
  let items = []
  let hasMore = false
  try {
    const d = await api(
      '/x/space/wbi/arc/search',
      { mid, pn, ps, order: 'pubdate', platform: 'web', web_location: 1550101, order_avoided: 'true', ...dmParams() },
      ctx,
      { signed: true },
    )
    items = cards(d.list?.vlist)
    hasMore = pn * ps < (Number(d.page?.count) || 0)
  } catch (e) {
    if (e.status === 401) throw e
    // Đường dự phòng ít bị chống bot hơn
    const d = await api('/x/series/recArchivesByKeywords', { mid, keywords: '', pn, ps, orderby: 'pubdate' }, ctx)
    items = cards(d.archives)
    hasMore = pn * ps < (Number(d.page?.total) || 0)
  }
  let info = null
  if (pn === 1) {
    try {
      const c = await api('/x/web-interface/card', { mid }, ctx)
      info = channel({ ...c.card, fans: c.follower ?? c.card?.fans })
    } catch {
      info = null
    }
  }
  return { info, items, hasMore }
}

async function favs(ctx) {
  const mid = await myMid(ctx)
  const d = await api('/x/v3/fav/folder/created/list-all', { up_mid: mid, type: 2 }, ctx)
  return { items: (d.list || []).map((f) => ({ id: String(f.id), title: stripHtml(f.title), count: Number(f.media_count) || 0 })) }
}

async function fav(ctx) {
  const id = String(ctx.query.id || '')
  if (!/^\d+$/.test(id)) throw new UpstreamError('id thư mục không hợp lệ', 400)
  const pn = Number(ctx.query.pn) || 1
  const d = await api('/x/v3/fav/resource/list', { media_id: id, pn, ps: 20, platform: 'web', order: 'mtime' }, ctx)
  const medias = (d.medias || []).filter((m) => m.type === 2 && m.attr !== 9 && m.title !== '已失效视频')
  return { items: cards(medias), hasMore: !!d.has_more }
}

async function later(ctx) {
  await myMid(ctx)
  const d = await api('/x/v2/history/toview', {}, ctx)
  return { items: cards(d.list), hasMore: false }
}

module.exports = {
  SITE,
  REFERER,
  handlers: {
    home,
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
    favs,
    fav,
    later,
  },
}
