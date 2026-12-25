'use strict'
/**
 * Lịch phát sóng (EPG) cho AnTV — tải file XMLTV từ nguồn cấu hình, khớp với kênh của AnTV.
 *
 * Nguồn đặt trong DATA_DIR/epg-sources.txt (mỗi dòng 1 URL .xml hoặc .xml.gz; dòng bắt đầu bằng # là ghi chú),
 * hoặc biến môi trường EPG_SOURCES (ngăn nhau bằng dấu phẩy). Không có nguồn thì tab Lịch hiện hướng dẫn,
 * không báo lỗi. XMLTV là định dạng chuẩn mà iptv-org và hầu hết nguồn EPG dùng.
 *
 * Khớp kênh 2 lớp: theo mã kênh (id) trước — kênh AnTV dùng mã iptv-org như "DongNaiTV1.vn"; nếu nguồn dùng mã
 * khác thì khớp tiếp theo TÊN kênh đã chuẩn hoá. Vì vậy dùng được cả nguồn theo mã iptv-org lẫn nguồn theo tên.
 *
 * Tải lại mỗi 6 giờ, lưu DATA_DIR/epg.json. Trạng thái lưu DATA_DIR/epg-state.json để /epg/status đọc được
 * kể cả sau khi khởi động lại.
 */
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const FILE = () => path.join(DATA_DIR, 'epg.json')
const STATE = () => path.join(DATA_DIR, 'epg-state.json')
const SRC_FILE = () => path.join(DATA_DIR, 'epg-sources.txt')
const LOCK = () => path.join(DATA_DIR, 'epg.lock')
const HOUR = 3600e3
const REFRESH = 6 * HOUR
const KEEP_PAST = 6 * HOUR // giữ lại chương trình đã phát trong 6 giờ gần đây
const KEEP_FUTURE = 3 * 24 * HOUR // và lịch tới 3 ngày
const LOCK_TTL = 20 * 60e3
/** Tăng số này khi đổi cách tải/khớp → deploy xong tự tải lại ngay */
const EPG_VER = 2 // đổi nguồn mặc định sang epg.io.vn → deploy xong tự tải lại

/** Nguồn mặc định (community, có thể đổi): các URL XMLTV gộp kênh Việt Nam.
 *  Đặt nguồn riêng trong data/epg-sources.txt để ghi đè hoàn toàn danh sách này. */
const DEFAULT_SOURCES = [
  // epg.io.vn (lichphatsong.io.vn) — lịch phát sóng truyền hình Việt Nam, dạng XMLTV.
  // Bản khác: epgc.xml.gz (kèm mô tả đầy đủ), epg.xml (không nén). Đổi trong data/epg-sources.txt.
  'https://epg.io.vn/epg.xml.gz',
]

function sources() {
  const env = String(process.env.EPG_SOURCES || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (env.length) return env
  try {
    const lines = fs.readFileSync(SRC_FILE(), 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
    if (lines.length) return lines
  } catch {}
  return DEFAULT_SOURCES
}

// ------------------------------------------------------------------ chuẩn hoá tên để khớp
const fold = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\b(hd|sd|fhd|4k|kênh|kenh|channel|tv|truyen hinh)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')

// ------------------------------------------------------------------ trạng thái
let state = { attemptAt: 0, okAt: 0, error: '', running: false, sources: [] }

function loadState() {
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(STATE(), 'utf8')) }
  } catch {}
  return state
}
function saveState() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = STATE() + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ ...state, at: Date.now() }))
    fs.renameSync(tmp, STATE())
  } catch {}
}

// ------------------------------------------------------------------ dữ liệu
// db = { at, ver, chans: { key: { names:[], progs: [[start,stop,title,desc,cat], ...] } } }
// key = mã kênh gốc trong XMLTV; để khớp AnTV mình lập thêm 2 bảng tra id/tên.
let db = null
let dbMtime = 0

function load(force = false) {
  if (db && !force) {
    try {
      const m = fs.statSync(FILE()).mtimeMs
      if (m > dbMtime + 500) return load(true)
    } catch {}
    return db
  }
  try {
    db = JSON.parse(fs.readFileSync(FILE(), 'utf8'))
    dbMtime = fs.statSync(FILE()).mtimeMs
  } catch {
    db = { at: 0, ver: 0, chans: {} }
  }
  db.chans ||= {}
  buildIndex()
  return db
}

let byId = new Map() // mã kênh (thường hoá) -> key
let byName = new Map() // tên kênh (fold) -> key
function buildIndex() {
  byId = new Map()
  byName = new Map()
  for (const [key, c] of Object.entries(db.chans)) {
    byId.set(key.toLowerCase(), key)
    for (const n of c.names || []) {
      const f = fold(n)
      if (f && !byName.has(f)) byName.set(f, key)
    }
  }
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = FILE() + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(db))
  fs.renameSync(tmp, FILE())
  try {
    dbMtime = fs.statSync(FILE()).mtimeMs
  } catch {}
}

// ------------------------------------------------------------------ XMLTV
const decode = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .trim()

/** "20261225060000 +0700" → epoch ms */
function xmltvTime(s) {
  const m = /(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(String(s || ''))
  if (!m) return 0
  const [, Y, Mo, D, h, mi, se, tz] = m
  let off = 0
  if (tz) off = (tz[0] === '-' ? -1 : 1) * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(3, 5)))
  return Date.UTC(+Y, +Mo - 1, +D, +h, +mi - off, +(se || 0))
}

const tagText = (block, tag) => {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(block)
  return m ? decode(m[1]) : ''
}

/** Nạp một file XMLTV vào db.chans. Trả về { chans, progs }. */
function ingest(xml) {
  let nc = 0
  let np = 0
  // kênh: lấy tên hiển thị để khớp theo tên
  const chanRe = /<channel\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/gi
  let m
  while ((m = chanRe.exec(xml))) {
    const key = decode(m[1])
    if (!key) continue
    const names = []
    const dnRe = /<display-name[^>]*>([\s\S]*?)<\/display-name>/gi
    let d
    while ((d = dnRe.exec(m[2]))) {
      const t = decode(d[1])
      if (t) names.push(t)
    }
    const c = (db.chans[key] ||= { names: [], progs: [] })
    for (const n of names) if (!c.names.includes(n)) c.names.push(n)
    nc++
  }
  // chương trình
  const prRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi
  while ((m = prRe.exec(xml))) {
    const attr = m[1]
    const ch = decode((/\bchannel="([^"]+)"/.exec(attr) || [])[1] || '')
    if (!ch) continue
    const start = xmltvTime((/\bstart="([^"]+)"/.exec(attr) || [])[1])
    const stop = xmltvTime((/\bstop="([^"]+)"/.exec(attr) || [])[1])
    if (!start) continue
    const title = tagText(m[2], 'title')
    if (!title) continue
    const c = (db.chans[ch] ||= { names: [], progs: [] })
    c.progs.push([start, stop, title, tagText(m[2], 'desc'), tagText(m[2], 'category')])
    np++
  }
  return { chans: nc, progs: np }
}

async function fetchXml(u) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), 60000)
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'AnTV-EPG/1.0', 'Accept-Encoding': 'gzip' }, signal: ac.signal })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    let buf = Buffer.from(await r.arrayBuffer())
    // tự giải nén nếu là gzip (theo đuôi .gz hoặc magic 1f 8b)
    if (u.endsWith('.gz') || (buf[0] === 0x1f && buf[1] === 0x8b)) buf = zlib.gunzipSync(buf)
    return buf.toString('utf8')
  } finally {
    clearTimeout(t)
  }
}

// ------------------------------------------------------------------ tải
function lockBusy() {
  try {
    const st = fs.statSync(LOCK())
    if (Date.now() - st.mtimeMs > LOCK_TTL) return false
    const pid = Number(fs.readFileSync(LOCK(), 'utf8').trim())
    if (!pid || pid === process.pid) return false
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  } catch {
    return false
  }
}

async function refresh(log = () => {}) {
  if (state.running || lockBusy()) return { skipped: true }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(LOCK(), String(process.pid))
  } catch {}
  state = { ...loadState(), running: true, attemptAt: Date.now(), error: '', sources: [] }
  saveState()
  const srcs = sources()
  db = { at: 0, ver: EPG_VER, chans: {} }
  let okAny = false
  try {
    for (const u of srcs) {
      const rec = { url: u, ok: false, chans: 0, progs: 0, error: '' }
      try {
        const xml = await fetchXml(u)
        const r = ingest(xml)
        rec.ok = true
        rec.chans = r.chans
        rec.progs = r.progs
        okAny = okAny || r.progs > 0
        log(`${u}: ${r.chans} kênh, ${r.progs} chương trình`)
      } catch (e) {
        rec.error = e.message
        log(`${u}: LỖI ${e.message}`)
      }
      state.sources.push(rec)
      saveState()
    }
    // cắt bớt chương trình quá cũ / quá xa, sắp xếp
    const now = Date.now()
    for (const key of Object.keys(db.chans)) {
      const c = db.chans[key]
      const seen = new Set()
      c.progs = c.progs
        .filter((p) => p[1] ? p[1] > now - KEEP_PAST && p[0] < now + KEEP_FUTURE : p[0] > now - KEEP_PAST && p[0] < now + KEEP_FUTURE)
        .sort((a, b) => a[0] - b[0])
        .filter((p) => {
          const k = p[0] + '|' + p[2] // khử trùng khi nhiều nguồn có cùng kênh
          if (seen.has(k)) return false
          seen.add(k)
          return true
        })
      if (!c.progs.length && !(c.names || []).length) delete db.chans[key]
    }
    db.at = Date.now()
    db.ver = EPG_VER
    save()
    buildIndex()
    state.okAt = okAny ? db.at : state.okAt
    if (!okAny) state.error = state.error || 'Nguồn không trả về chương trình nào — kiểm tra link trong data/epg-sources.txt'
    else state.error = ''
    log(`xong: ${Object.keys(db.chans).length} kênh có lịch`)
    return { chans: Object.keys(db.chans).length }
  } catch (e) {
    state.error = e.message
    return { error: e.message }
  } finally {
    state.running = false
    saveState()
    try {
      fs.unlinkSync(LOCK())
    } catch {}
  }
}

let timer = null
function start() {
  if (timer || process.env.EPG_OFF === '1') return
  const tick = () => {
    load(true)
    if (db.ver !== EPG_VER || Date.now() - (db.at || 0) > REFRESH - 60e3) refresh((m) => console.log('[epg]', m)).catch((e) => console.error('[epg]', e.message))
  }
  setTimeout(tick, Number(process.env.EPG_DELAY || 8000)).unref()
  timer = setInterval(tick, 30 * 60e3)
  timer.unref()
}

// ------------------------------------------------------------------ truy vấn
/** tìm key trong EPG cho 1 kênh AnTV (id + tên). */
function keyFor(id, name) {
  if (!db) load()
  const byid = byId.get(String(id || '').toLowerCase())
  if (byid) return byid
  const f = fold(name)
  return f ? byName.get(f) || null : null
}

function progsOf(key) {
  return (db.chans[key] && db.chans[key].progs) || []
}

/** chương trình đang chiếu + sắp tới cho 1 kênh */
function nowNext(key, at = Date.now()) {
  const ps = progsOf(key)
  let now = null
  let next = null
  for (let i = 0; i < ps.length; i++) {
    const [s, e] = ps[i]
    const end = e || (ps[i + 1] ? ps[i + 1][0] : s + 3600e3)
    if (s <= at && at < end) {
      now = fmt(ps[i], end)
      next = ps[i + 1] ? fmt(ps[i + 1]) : null
      return { now, next }
    }
    if (s > at) {
      next = fmt(ps[i])
      return { now: null, next }
    }
  }
  return { now: null, next: null }
}

const fmt = (p, endOverride) => ({ start: p[0], stop: endOverride || p[1] || 0, title: p[2], desc: p[3] || '', cat: p[4] || '' })

/** GET /epg/now?ids=a,b,c&names=A|B|C → { id: {now, next} } */
function apiNow(q) {
  load()
  const ids = String(q.ids || '').split(',').map((s) => s.trim()).filter(Boolean)
  const names = String(q.names || '').split('|')
  const at = Number(q.at) || Date.now()
  const out = {}
  ids.forEach((id, i) => {
    const key = keyFor(id, names[i])
    out[id] = key ? nowNext(key, at) : { now: null, next: null }
  })
  return out
}

/** GET /epg/day?id=&name=&date=YYYY-MM-DD&tzoff=420 (phút) */
function apiDay(q) {
  load()
  const key = keyFor(q.id, q.name)
  if (!key) return { id: q.id, items: [], hasEpg: false }
  const tzoff = q.tzoff != null ? Number(q.tzoff) : 420 // mặc định +07:00
  let from = -Infinity
  let to = Infinity
  if (q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date)) {
    const [Y, M, D] = q.date.split('-').map(Number)
    from = Date.UTC(Y, M - 1, D, 0, 0) - tzoff * 60e3
    to = from + 24 * HOUR
  }
  const ps = progsOf(key)
  const items = ps
    .filter((p) => p[0] < to && (p[1] || p[0] + 3600e3) > from)
    .map((p, i, a) => fmt(p, p[1] || (a[i + 1] ? a[i + 1][0] : 0)))
  return { id: q.id, hasEpg: ps.length > 0, items }
}

/** GET /epg/channels → danh sách key có lịch (để web biết kênh nào có EPG) */
function apiChannels() {
  load()
  return { ids: [...byId.keys()], count: Object.keys(db.chans).length }
}

function status() {
  load()
  const st = loadState()
  let maxStart = 0
  for (const c of Object.values(db.chans)) {
    const ps = c.progs
    if (ps.length) maxStart = Math.max(maxStart, ps[ps.length - 1][0])
  }
  return {
    at: db.at || 0,
    channels: Object.keys(db.chans).length,
    maxStart,
    running: st.running || false,
    attemptAt: st.attemptAt || 0,
    okAt: st.okAt || 0,
    error: st.error || '',
    sources: st.sources || [],
    configured: sources(),
    dataDir: DATA_DIR,
  }
}

class EpgError extends Error {
  constructor(m, s = 500) {
    super(m)
    this.status = s
  }
}

async function handle(req, res, pathName, query, { sendJSON }) {
  if (!pathName.startsWith('/epg/')) return false
  try {
    if (require('./site').get().epg === '0') throw new EpgError('Quản trị đã tắt Lịch phát sóng', 403)
    const p = pathName.slice(5)
    if (p === 'now') sendJSON(res, 200, { code: 0, data: apiNow(query) })
    else if (p === 'day') sendJSON(res, 200, { code: 0, data: apiDay(query) })
    else if (p === 'channels') sendJSON(res, 200, { code: 0, data: apiChannels() })
    else if (p === 'status') sendJSON(res, 200, { code: 0, data: status() })
    else if (p === 'refresh') {
      refresh((m) => console.log('[epg]', m)).catch((e) => console.error('[epg]', e.message))
      sendJSON(res, 200, { code: 0, data: { started: true, status: status() } })
    } else sendJSON(res, 404, { code: -404, message: 'Không có' })
  } catch (e) {
    sendJSON(res, e.status || 500, { code: -1, message: e.message })
  }
  return true
}

module.exports = { start, refresh, handle, apiNow, apiDay, status, _reset: () => (db = null) }
