'use strict'
/**
 * Phim ngắn PineDrama (bản tiếng Việt) qua API dữ liệu api.sansekai.my.id.
 *
 *   GET /pd/list?tab=trending|foryou&cursor=   danh sách (phân trang bằng cursor)
 *   GET /pd/search?q=&page=                    tìm kiếm
 *   GET /pd/detail?id=                         chi tiết + số tập
 *   GET /pd/play?id=&ep=                       chuyển hướng (302) tới luồng phát của tập (qua /pd/stream)
 *   GET /pd/stream?u=&s=                       chuyển tiếp video, viết lại m3u8 — chỉ nhận link có chữ ký do cầu nối tạo
 *
 * API key: biến PINEDRAMA_KEY hoặc file data/pinedrama_key (đọc lại mỗi lần, đổi key không cần khởi động lại).
 * Dữ liệu lưu tạm dùng chung cho mọi người (danh sách 10 phút, tìm kiếm 30 phút, chi tiết 6 giờ, link tập 15 phút).
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { Readable } = require('node:stream')

const pdtt = require('./pdtt')
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const UPSTREAM = (process.env.PINEDRAMA_API || 'https://api.sansekai.my.id/api').replace(/\/+$/, '')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const MIN = 60 * 1000

class PdError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

function key() {
  if (process.env.PINEDRAMA_KEY) return process.env.PINEDRAMA_KEY.trim()
  try {
    return fs.readFileSync(path.join(DATA_DIR, 'pinedrama_key'), 'utf8').trim()
  } catch {
    return ''
  }
}

// khoá ký link video (tạo một lần, lưu trong data/) — proxy chỉ chuyển tiếp link có chữ ký hợp lệ
let secret = ''
function sec() {
  if (secret) return secret
  const f = path.join(DATA_DIR, 'pd_secret')
  try {
    secret = fs.readFileSync(f, 'utf8').trim()
  } catch {
    /* chưa có */
  }
  if (!secret) {
    secret = crypto.randomBytes(24).toString('hex')
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true })
      fs.writeFileSync(f, secret, { mode: 0o600 })
    } catch {
      /* chỉ dùng trong bộ nhớ */
    }
  }
  return secret
}
const sign = (u) => crypto.createHmac('sha256', sec()).update(u).digest('base64url').slice(0, 22)
/** Đường dẫn tương đối (cùng tên miền cầu nối) để trình phát tự ghép với địa chỉ playlist. */
const streamPath = (u) => `/pd/stream?u=${encodeURIComponent(u)}&s=${sign(u)}`

const cache = new Map() // url -> { at, data }
// Link tập (tốn lượt key) lưu ra đĩa để khởi động lại / deploy không phải lấy lại
const EP_FILE = () => path.join(DATA_DIR, 'pd-episodes.json')
let epLoaded = false
function loadEp() {
  if (epLoaded) return
  epLoaded = true
  try {
    const o = JSON.parse(fs.readFileSync(EP_FILE(), 'utf8'))
    for (const [u, v] of Object.entries(o)) if (Date.now() - v.at < 3 * 3600e3) cache.set(u, v)
  } catch {}
}
let epTimer = null
function saveEp() {
  clearTimeout(epTimer)
  epTimer = setTimeout(() => {
    const o = {}
    for (const [u, v] of cache) if (u.includes('/get-episode') && Date.now() - v.at < 3 * 3600e3) o[u] = v
    fs.promises.writeFile(EP_FILE(), JSON.stringify(o), { mode: 0o600 }).catch(() => {})
  }, 1000)
}
async function upstream(sub, params, ttl, useKey = false) {
  loadEp()
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''))
  const url = `${UPSTREAM}/${sub}?${qs}`
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < ttl) return hit.data
  // Key có giới hạn lượt: chỉ dùng khi lấy link tập (danh mục không cần key)
  const k = useKey ? key() : ''
  const headers = { accept: 'application/json', 'accept-language': 'vi,en;q=0.8', 'user-agent': UA, referer: 'https://www.pinedrama.com/' }
  if (k) Object.assign(headers, { 'x-api-key': k, apikey: k, authorization: `Bearer ${k}` })
  let r
  try {
    r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) })
  } catch {
    if (hit) return hit.data
    throw new PdError('Không kết nối được máy chủ dữ liệu PineDrama')
  }
  const text = await r.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    if (hit) return hit.data
    throw new PdError(`Máy chủ dữ liệu PineDrama trả lỗi HTTP ${r.status}`)
  }
  if (!r.ok) {
    if (hit) return hit.data
    const msg = (data && (data.message || data.error)) || `HTTP ${r.status}`
    if (!useKey && key() && (r.status === 401 || r.status === 403)) return upstream(sub, params, ttl, true)
    if (r.status === 429 || /limit|quota|remaining|exceed/i.test(msg)) throw new PdError('Đã hết lượt xem PineDrama của API key (limit). Tập đã có người mở gần đây vẫn xem được.', 429)
    if (r.status === 401 || r.status === 403) throw new PdError(k ? `API key PineDrama bị từ chối: ${msg}` : 'Cầu nối chưa có API key PineDrama (file data/pinedrama_key)', 503)
    throw new PdError(`PineDrama: ${msg}`, r.status === 404 ? 404 : 502)
  }
  if (cache.size > 2000) cache.clear()
  cache.set(url, { at: Date.now(), data })
  if (useKey) saveEp()
  return data
}

function normalize(it) {
  const covers = Array.isArray(it.cover_urls) ? it.cover_urls : []
  return {
    id: String(it.collection_id || it.id || ''),
    title: it.title || it.name || 'Không tên',
    cover: it.cover || covers[0] || '',
    episodes: Number(it.total_episodes || it.episode_count || String(it.episode_label || '').replace(/\D+/g, '') || 0) || 0,
    views: Number(it.views || it.view_count || 0) || 0,
    categories: Array.isArray(it.categories) ? it.categories.join(', ') : it.categories || it.category || '',
    tags: Array.isArray(it.tags) ? it.tags.slice(0, 6) : [],
    desc: it.description || it.abstract || '',
    hot: !!it.label_hot,
    isNew: !!it.label_new,
    channel: it.channel || '',
  }
}

function listOf(data) {
  const d = data || {}
  const arr = d.collections || d.results || d.data?.collections || d.data?.results || d.list || d.items || (Array.isArray(d.data) ? d.data : [])
  return (Array.isArray(arr) ? arr : []).map(normalize).filter((x) => x.id)
}

/** Tìm link phát (m3u8 / mp4) trong dữ liệu trả về, không phụ thuộc tên trường. */
function pickPlayUrl(data) {
  const hits = []
  const walk = (v, k, depth) => {
    if (depth > 8 || v == null) return
    if (typeof v === 'string') {
      if (/^https?:\/\/\S+/i.test(v) && /\.(m3u8|mp4|m4v)(\?|$)/i.test(v)) hits.push({ url: v, key: String(k || '') })
      return
    }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, k, depth + 1))
    if (typeof v === 'object') Object.keys(v).forEach((kk) => walk(v[kk], kk, depth + 1))
  }
  walk(data, '', 0)
  if (!hits.length) {
    const m = JSON.stringify(data || {}).match(/https?:\\?\/\\?\/[^"'\s]+?\.(?:m3u8|mp4)[^"'\s]*/i)
    return m ? m[0].replace(/\\\//g, '/') : ''
  }
  const score = (h) => (/m3u8/i.test(h.key) ? 4 : 0) + (/play|url|video/i.test(h.key) ? 2 : 0) + (/m3u8/i.test(h.url) ? 1 : 0)
  hits.sort((a, b) => score(b) - score(a))
  return hits[0].url
}

async function list(q) {
  const cursor = String(q.cursor || '1')
  // danh mục tự cào (mới nhất / có tập miễn phí / xem nhiều) — không tốn lượt key
  if (q.tab === 'new' || q.tab === 'free' || q.tab === 'top') return pdtt.list(q.tab, Number(cursor) || 1)
  const tab = q.tab === 'foryou' ? 'foryou' : 'trending'
  let d
  try {
    d = await upstream(`pinedrama/${tab}`, { lang: 'vi', cursor }, 10 * MIN)
  } catch (e) {
    // nguồn sansekai lỗi → dùng danh mục tự cào
    const own = pdtt.list('top', Number(cursor) || 1)
    if (own.items.length) return own
    throw e
  }
  const items = listOf(d)
  const next = d?.cursor != null && d.cursor !== '' ? String(d.cursor) : String(Number(cursor) + 1)
  return { items, cursor: next, hasMore: !!(d?.has_more ?? items.length) && items.length > 0 }
}

async function search(q) {
  const query = String(q.q || '').trim()
  if (!query) throw new PdError('Thiếu từ khoá', 400)
  const page = Number(q.page) || 1
  const own = page === 1 ? pdtt.search(query) : []
  let d = null
  try {
    d = await upstream('pinedrama/search', { query, page, lang: 'vi' }, 30 * MIN)
  } catch (e) {
    if (!own.length) throw e
  }
  const theirs = d ? listOf(d) : []
  const seen = new Set(own.map((x) => x.id))
  const items = [...own, ...theirs.filter((x) => !seen.has(x.id))]
  return { items, page: page + 1, hasMore: !!d && !!(d?.has_more ?? theirs.length >= 10) && theirs.length > 0 }
}

async function detail(q) {
  const id = String(q.id || '').replace(/\D+/g, '')
  if (!id) throw new PdError('Thiếu id phim', 400)
  const own = pdtt.get(id)
  let d
  try {
    d = await upstream('pinedrama/detail', { collection_id: id, lang: 'vi' }, 6 * 60 * MIN)
  } catch (e) {
    if (own) return own
    throw e
  }
  const base = d?.data && !d.collection_id ? d.data : d
  const n = { ...normalize({ collection_id: id, ...base }), id }
  if (own) for (const k of ['title', 'cover', 'desc', 'categories']) if (!n[k] || n[k] === 'Không tên') n[k] = own[k]
  if (own && !n.episodes) n.episodes = own.episodes
  return { ...n, free: own?.free || 0 }
}

async function episodeUrl(id, ep) {
  const d = await upstream('pinedrama/get-episode', { collection_id: id, episodeNumber: ep, lang: 'vi' }, 3 * 60 * MIN, true)
  const url = pickPlayUrl(d)
  if (!url) throw new PdError('Không tìm thấy link phát của tập này', 404)
  return url
}

/** /pd/play → 302 tới luồng phát đã ký (trình phát tự theo chuyển hướng; m3u8 con ghép theo đường dẫn tương đối). */
async function play(req, res, q, setCors) {
  const id = String(q.id || '').replace(/\D+/g, '')
  const ep = Math.max(1, Number(q.ep) || 1)
  if (!id) throw new PdError('Thiếu id phim', 400)
  // tập có link miễn phí (từ feed công khai) → phát thẳng từ CDN, không tốn lượt key
  const free = pdtt.freeEpisode(id, ep)
  if (free) {
    setCors(res)
    res.writeHead(302, { Location: free, 'Cache-Control': 'no-store' })
    return res.end()
  }
  const url = await episodeUrl(id, ep)
  setCors(res)
  res.writeHead(302, { Location: streamPath(url), 'Cache-Control': 'no-store' })
  res.end()
}

function rewritePlaylist(text, baseUrl) {
  const to = (u) => {
    const raw = String(u).trim()
    if (!raw || raw.startsWith('data:')) return u
    try {
      return streamPath(new URL(raw, baseUrl).toString())
    } catch {
      return u
    }
  }
  return text
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim()
      if (!t) return line
      if (t.startsWith('#')) return line.replace(/URI="([^"]*)"/g, (_, u) => `URI="${to(u)}"`)
      return to(t)
    })
    .join('\n')
}

async function stream(req, res, q, setCors) {
  const u = String(q.u || '')
  // chỉ chuyển tiếp link do chính cầu nối ký → không ai mượn được máy chủ để tải thứ khác
  const s = String(q.s || '')
  const good = sign(u)
  if (!u || s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) throw new PdError('Link không hợp lệ', 403)
  let target
  try {
    target = new URL(u)
  } catch {
    throw new PdError('Link không hợp lệ', 400)
  }
  if (!/^https?:$/.test(target.protocol)) throw new PdError('Link không hợp lệ', 400)
  const headers = { 'user-agent': UA, accept: '*/*', referer: 'https://www.pinedrama.com/' }
  if (req.headers.range) headers.range = req.headers.range
  const ac = new AbortController()
  req.on('close', () => ac.abort())
  let r
  try {
    r = await fetch(target, { headers, redirect: 'follow', signal: ac.signal })
  } catch {
    throw new PdError('Không tải được video từ nguồn', 502)
  }
  const ct = (r.headers.get('content-type') || '').toLowerCase()
  setCors(res)
  if (ct.includes('mpegurl') || /\.m3u8(\?|$)/i.test(target.pathname)) {
    const text = await r.text()
    if (!r.ok) {
      res.writeHead(r.status, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(text.slice(0, 500))
    }
    const body = rewritePlaylist(text, r.url || u)
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-cache' })
    return res.end(body)
  }
  const out = { 'Cache-Control': 'public, max-age=3600', 'Accept-Ranges': 'bytes' }
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
    const v = r.headers.get(h)
    if (v) out[h] = v
  }
  res.writeHead(r.status, out)
  if (!r.body) return res.end()
  const node = Readable.fromWeb(r.body)
  node.on('error', () => res.destroy())
  node.pipe(res)
}

/** Cầu nối gọi: trả true nếu đã xử lý. */
async function handle(req, res, pathName, query, { sendJSON, setCors }) {
  if (!pathName.startsWith('/pd/')) return false
  try {
    const p = pathName.slice(4)
    if (p !== 'stream' && require('./site').get().pineDrama === '0') throw new PdError('Quản trị đã tắt Phim ngắn PineDrama', 403)
    if (p === 'list') sendJSON(res, 200, { code: 0, data: await list(query) })
    else if (p === 'search') sendJSON(res, 200, { code: 0, data: await search(query) })
    else if (p === 'detail') sendJSON(res, 200, { code: 0, data: await detail(query) })
    else if (p === 'play') await play(req, res, query, setCors)
    else if (p === 'stream') await stream(req, res, query, setCors)
    else if (p === 'status') sendJSON(res, 200, { code: 0, data: { key: !!key(), cache: cache.size, catalog: pdtt.status() } })
    else sendJSON(res, 404, { code: -404, message: 'Không có' })
  } catch (e) {
    if (res.headersSent) res.destroy()
    else sendJSON(res, e.status || 500, { code: -1, message: e.message })
  }
  return true
}

module.exports = { handle, normalize, pickPlayUrl, rewritePlaylist, streamPath, sign }
