'use strict'
/**
 * Danh mục PineDrama lấy thẳng từ API công khai của app (com.ss.android.ttmd.video 48.3.3):
 *   - /aweme/v1/search/drama/                        → danh mục phim (JSON, không cần đăng nhập)
 *   - /tiktok/v1/paid_content/mini_drama/guest_landing → vài bộ giới thiệu (JSON)
 *   - /tiktok/md/mini_drama/feed/v1/                   → tập miễn phí có link mp4 (protobuf)
 *
 * Chạy nền mỗi 2 giờ, lưu DATA_DIR/pd-catalog.json. Chỉ phát các tập có link miễn phí,
 * không dùng token tài khoản, không lấy tập trả phí.
 *
 * Trạng thái cào ghi riêng ra DATA_DIR/pd-state.json để /pd/status đọc được kể cả khi
 * tiến trình vừa khởi động lại (trước đây chỉ nằm trong RAM nên luôn trả về 0).
 */
const fs = require('node:fs')
const path = require('node:path')
const proto = require('./pdproto')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const FILE = () => path.join(DATA_DIR, 'pd-catalog.json')
const STATE = () => path.join(DATA_DIR, 'pd-state.json')
const LOCK = () => path.join(DATA_DIR, 'pd-catalog.lock')
const HOST = process.env.PDTT_HOST || 'https://api-normal.tiktokv.com'
const UA = 'com.ss.android.ttmd.video/480303 (Linux; U; Android 13; en_US; Pixel 6; Build/TQ3A.230805.001)'
const HOUR = 3600e3
const EP_TTL = 5 * HOUR // link mp4 TikTok sống vài giờ → làm mới trước khi hết hạn
const REFRESH = 2 * HOUR // cào lại danh mục mỗi 2 giờ
/** Tăng số này mỗi khi đổi cách cào → deploy xong cầu nối tự cào lại ngay, không phải chạy tay */
const CRAWL_VER = 4
const LOCK_TTL = 25 * 60e3 // khoá cũ hơn chỗ này coi như tiến trình chết

const KEYWORDS = [
  // tiếng Việt
  'tổng tài', 'trọng sinh', 'báo thù', 'hôn nhân', 'ly hôn', 'xuyên không', 'cung đấu', 'thiên kim', 'mẹ đơn thân', 'chiến thần',
  'phim ngắn', 'ngôn tình', 'hào môn', 'sủng thê', 'người sói',
  // tiếng Anh
  'love', 'ceo', 'billionaire', 'revenge', 'marriage', 'divorce', 'secret', 'baby', 'werewolf', 'vampire', 'alpha', 'contract',
  'pregnant', 'mafia', 'royal', 'doctor', 'hidden identity', 'twins', 'tycoon', 'ex wife', 'rebirth', 'cinderella', 'boss',
  'heiress', 'dragon', 'return', 'military', 'system',
]
// chỉ lấy phim tiếng Việt
const REGIONS = [{ region: 'VN', language: 'vi' }]
const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
/** tên phim có dấu tiếng Việt */
const isVi = (t) => VI_RE.test(String(t || ''))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const parseJsonBig = (t) => JSON.parse(t.replace(/([:,]\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"'))
const rnd = (n) => Math.floor(Math.random() * n)
const device = () => '7' + String(rnd(1e9)).padStart(9, '0') + String(rnd(1e9)).padStart(9, '0')

async function request(p, params, { region = 'US', language = 'en', binary = false } = {}) {
  const d = device()
  const qs = new URLSearchParams({
    aid: '1233', app_name: 'trill', device_platform: 'android', version_code: '480303', version_name: '48.3.3', channel: 'googleplay',
    device_type: 'Pixel 6', os_version: '13', language, region, device_id: d, iid: d, ...params,
  })
  const headers = { 'User-Agent': UA, Accept: binary ? '*/*' : 'application/json' }
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), 25000)
  try {
    const r = await fetch(`${HOST}${p}?${qs}`, { headers, signal: ac.signal })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const buf = Buffer.from(await r.arrayBuffer())
    if (!buf.length) throw new Error('rỗng')
    return buf
  } finally {
    clearTimeout(t)
  }
}

const pickCover = (c) => {
  const l = (c && (c.url_list || c.urlList)) || []
  return l.find((u) => u.includes('.jpeg')) || l[0] || ''
}

// ------------------------------------------------------------------ trạng thái cào
/** Ghi ra đĩa để /pd/status luôn đọc được kể cả khi tiến trình vừa restart. */
let state = { attemptAt: 0, okAt: 0, error: '', phase: '', done: 0, total: 0 }

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE(), 'utf8'))
    state = { ...state, ...s }
  } catch {}
  return state
}

function saveState() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = STATE() + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ ...state, pid: process.pid, at: Date.now() }))
    fs.renameSync(tmp, STATE())
  } catch {}
}

// ------------------------------------------------------------------ dữ liệu
let db = null // { at, series: {cid: {...}}, eps: {cid: {ep: {mp4, vtt, dur, at, paid}}} }
let dbMtime = 0

function load(force = false) {
  if (db && !force) {
    // tiến trình khác vừa cào xong → đọc lại để không phục vụ dữ liệu cũ
    try {
      const m = fs.statSync(FILE()).mtimeMs
      if (m > dbMtime + 500) return load(true)
    } catch {}
    return db
  }
  try {
    db = JSON.parse(fs.readFileSync(FILE(), 'utf8'))
    dbMtime = fs.statSync(FILE()).mtimeMs
  } catch (e) {
    if (e.code !== 'ENOENT') state.error = state.error || `đọc danh mục: ${e.message}`
    db = { at: 0, series: {}, eps: {} }
  }
  db.series ||= {}
  db.eps ||= {}
  return db
}

function save() {
  const tmp = FILE() + '.tmp'
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(tmp, JSON.stringify(db))
  fs.renameSync(tmp, FILE())
  try {
    dbMtime = fs.statSync(FILE()).mtimeMs
  } catch {}
}

function addSeries(x, lang) {
  const cid = String(x.collection_id || x.collection_id_str || '')
  if (!/^\d{6,}$/.test(cid)) return false
  const cur = db.series[cid]
  const s = {
    id: cid,
    title: String(x.title || x.collection_name || '').trim(),
    cover: pickCover(x.cover),
    episodes: Number(x.num_videos || x.video_cnt || 0) || 0,
    views: Number(x.num_watched || 0) || 0,
    categories: Array.isArray(x.categories) ? x.categories.join(', ') : String(x.categories || ''),
    tags: (x.theme_tag_list || []).map((t) => t.name).filter(Boolean).slice(0, 6),
    desc: String(x.description || x.desc || ''),
    lang,
    seen: Date.now(),
  }
  if (!s.title || !isVi(s.title)) return false
  // ưu tiên bản tiếng Việt nếu đã có
  if (cur && cur.lang === 'vi' && lang !== 'vi') db.series[cid] = { ...s, title: cur.title, desc: cur.desc || s.desc, tags: cur.tags.length ? cur.tags : s.tags, lang: 'vi', cover: s.cover || cur.cover }
  else db.series[cid] = { ...cur, ...s, cover: s.cover || cur?.cover || '' }
  return !cur
}

/** Tiêu đề tập phim trong feed hay bị cắt cụt ("01", "15.mp4") → dọn lại cho ra tên bộ. */
function cleanTitle(desc) {
  const t = String(desc || '')
    .replace(/\.(mp4|m3u8|mov)\s*$/i, '')
    .replace(/\s*[-–—]?\s*(EP|Tập|Episode|Phần)\.?\s*\d+\s*$/i, '')
    .replace(/^\s*(EP|Tập|Episode)\.?\s*\d+\s*[-–—:]?\s*/i, '')
    .replace(/[-\s#]*\d+\s*$/, '')
    .trim()
  return /[a-zA-ZÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯư]{4,}/.test(t) ? t : ''
}

function addEpisode(it) {
  if (!it.collection_id || !it.mp4 || !it.episode) return false
  const cid = String(it.collection_id)
  // chỉ nhận tập của phim tiếng Việt (đã có trong danh mục, hoặc tên tập có dấu tiếng Việt)
  if (!db.series[cid] && !isVi(cleanTitle(it.desc))) return false
  db.eps[cid] ||= {}
  const isNew = !db.eps[cid][it.episode]
  db.eps[cid][it.episode] = { mp4: it.mp4, vtt: it.subtitles || '', dur: it.duration_ms || 0, at: Date.now(), paid: false }
  const title = cleanTitle(it.desc)
  if (!db.series[cid]) {
    db.series[cid] = {
      id: cid, title: title || `Phim ngắn ${cid.slice(-6)}`, cover: it.cover || '', episodes: it.total_episodes || 0,
      views: 0, categories: '', tags: [], desc: '', lang: 'en', seen: Date.now(),
    }
  } else {
    if (it.total_episodes && !db.series[cid].episodes) db.series[cid].episodes = it.total_episodes
    if (title && /^Phim ngắn \d+$/.test(db.series[cid].title)) db.series[cid].title = title
  }
  return isNew
}

function prune() {
  // bỏ phim không phải tiếng Việt (kể cả dữ liệu cũ đã lưu)
  for (const cid of Object.keys(db.series)) {
    if (!isVi(db.series[cid].title)) {
      delete db.series[cid]
      delete db.eps[cid]
    }
  }
  const now = Date.now()
  for (const cid of Object.keys(db.eps)) {
    for (const ep of Object.keys(db.eps[cid])) if (now - db.eps[cid][ep].at > EP_TTL) delete db.eps[cid][ep]
    if (!Object.keys(db.eps[cid]).length) delete db.eps[cid]
  }
  // phim không thấy lại trong 30 ngày → bỏ
  for (const cid of Object.keys(db.series)) if (now - (db.series[cid].seen || 0) > 30 * 24 * HOUR) delete db.series[cid]
}

// ------------------------------------------------------------------ cào
let running = false

function pidAlive(pid) {
  if (!pid || pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Khoá cũ (tiến trình cào trước bị kill / pm2 restart) không được chặn mãi. */
function lockBusy() {
  try {
    const st = fs.statSync(LOCK())
    if (Date.now() - st.mtimeMs > LOCK_TTL) return false
    return pidAlive(Number(fs.readFileSync(LOCK(), 'utf8').trim()))
  } catch {
    return false
  }
}

async function crawl(log = () => {}) {
  if (running) return { skipped: 'đang cào' }
  // hai tiến trình cầu nối chạy cùng lúc (lúc deploy) → chỉ một bên cào
  if (lockBusy()) {
    log('bỏ qua: tiến trình khác đang cào')
    return { skipped: 'khoá' }
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(LOCK(), String(process.pid))
  } catch {}
  running = true
  state = { ...loadState(), attemptAt: Date.now(), error: '', phase: 'search', done: 0, total: 0 }
  saveState()
  let added = 0
  let eps = 0
  try {
    load(true)
    state.total = KEYWORDS.length * REGIONS.length
    for (const loc of REGIONS) {
      for (const kw of KEYWORDS) {
        for (let page = 0; page < 2; page++) {
          try {
            const d = parseJsonBig((await request('/aweme/v1/search/drama/', { keyword: kw, count: 10, cursor: page * 10 }, loc)).toString('utf8'))
            const list = d.drama_list || []
            for (const x of list) if (addSeries(x, loc.language)) added++
            if (!list.length || !d.has_more) break
          } catch (e) {
            log(`search ${loc.region} "${kw}": ${e.message}`)
            state.error = `search: ${e.message}`
          }
          await sleep(250)
        }
        state.done++
        if (state.done % 10 === 0) saveState()
      }
      try {
        const d = parseJsonBig((await request('/tiktok/v1/paid_content/mini_drama/guest_landing', { count: 20, cursor: 0 }, loc)).toString('utf8'))
        for (const x of d.collections || []) if (addSeries(x, loc.language)) added++
      } catch {}
    }
    // feed đổi nội dung theo lần gọi → quét nhiều lượt, nhiều vùng
    state.phase = 'feed'
    // số liệu bước feed để chẩn đoán khi withFree = 0
    state.feed = { calls: 0, ok: 0, fail: 0, bytes: 0, items: 0, cid: 0, mp4: 0, ep: 0, error: '' }
    saveState()
    for (let pass = 0; pass < 12; pass++) {
      for (const region of ['VN']) {
        try {
          const buf = await request('/tiktok/md/mini_drama/feed/v1/', { count: 12, cursor: 0 }, { region, language: region === 'VN' ? 'vi' : 'en', binary: true })
          const items = proto.parseFeed(buf)
          const f = state.feed
          f.ok++
          f.bytes += buf.length
          f.items += items.length
          for (const it of items) {
            if (it.collection_id) f.cid++
            if (it.mp4) f.mp4++
            if (it.episode) f.ep++
            if (addEpisode(it)) eps++
          }
          log(`feed ${region}: ${buf.length} byte, ${items.length} tập, có mã phim ${items.filter((i) => i.collection_id).length}, có mp4 ${items.filter((i) => i.mp4).length}, có số tập ${items.filter((i) => i.episode).length}`)
        } catch (e) {
          state.feed.fail++
          state.feed.error = `${region}: ${e.message}`
          log(`feed ${region}: ${e.message}`)
        }
        state.feed.calls++
        await sleep(300)
      }
    }
    prune()
    db.at = Date.now()
    db.ver = CRAWL_VER
    save()
    state.okAt = db.at
    state.phase = ''
    state.error = ''
    log(`xong: +${added} phim, +${eps} tập · tổng ${Object.keys(db.series).length} phim`)
    return { added, eps, series: Object.keys(db.series).length }
  } catch (e) {
    state.error = e.message
    log('LỖI: ' + e.message)
    return { error: e.message }
  } finally {
    running = false
    state.phase = ''
    state.done = 0
    state.total = 0
    try {
      fs.unlinkSync(LOCK())
    } catch {}
    saveState()
  }
}

let timer = null
function start() {
  if (timer || process.env.PDTT_OFF === '1') return
  const tick = () => {
    load(true) // đọc lại (tiến trình kia có thể vừa cào)
    if (db.ver !== CRAWL_VER || Date.now() - (db.at || 0) > REFRESH - 60e3) crawl((m) => console.log('[pdtt]', m)).catch((e) => console.error('[pdtt]', e.message))
  }
  setTimeout(tick, Number(process.env.PDTT_DELAY || 3000)).unref()
  timer = setInterval(tick, 15 * 60e3)
  timer.unref()
}

/** Gọi tay từ /pd/crawl hoặc bin/pd-crawl.js */
function trigger(log) {
  return crawl(log)
}

// ------------------------------------------------------------------ truy vấn
const bigCmp = (a, b) => (BigInt(b) > BigInt(a) ? 1 : BigInt(b) < BigInt(a) ? -1 : 0)

function liveEpisodes(cid) {
  const now = Date.now()
  return Object.entries(db.eps[cid] || {}).filter(([, e]) => now - e.at < EP_TTL)
}

function view(s) {
  const eps = liveEpisodes(s.id)
  const freeEps = eps.filter(([, e]) => !e.paid).map(([n]) => Number(n)).sort((a, b) => a - b)
  const allEps = eps.map(([n]) => Number(n)).sort((a, b) => a - b)
  return { id: s.id, title: s.title, cover: s.cover, episodes: s.episodes, views: s.views, categories: s.categories, tags: s.tags || [], desc: s.desc, hot: false, isNew: false, channel: '', free: freeEps.length, freeEps, eps: allEps }
}

/** tab: new (id lớn = mới, vì id TikTok chứa thời gian) | free (có tập xem miễn phí) | top (nhiều lượt xem) */
function list(tab, page = 1, size = 30) {
  load()
  let arr = Object.values(db.series).filter((s) => isVi(s.title))
  if (tab === 'free') arr = arr.filter((s) => liveEpisodes(s.id).some(([, e]) => !e.paid))
  if (tab === 'top') arr.sort((a, b) => (b.views || 0) - (a.views || 0))
  else arr.sort((a, b) => bigCmp(a.id, b.id))
  if (tab === 'new') {
    const vi = arr.filter((s) => s.lang === 'vi')
    const en = arr.filter((s) => s.lang !== 'vi')
    arr = vi.length >= 12 ? [...vi, ...en] : arr
  }
  const start = (page - 1) * size
  const items = arr.slice(start, start + size).map(view)
  return { items, cursor: String(page + 1), hasMore: start + size < arr.length, total: arr.length }
}

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

function search(q, limit = 60) {
  load()
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return Object.values(db.series)
    .filter((s) => isVi(s.title))
    .map((s) => {
      const hay = fold(`${s.title} ${s.tags?.join(' ')} ${s.categories}`)
      const desc = fold(s.desc)
      let sc = 0
      for (const w of words) sc += hay.includes(w) ? 3 : desc.includes(w) ? 1 : -10
      return [sc, s]
    })
    .filter(([sc]) => sc > 0)
    .sort((a, b) => b[0] - a[0] || (b[1].views || 0) - (a[1].views || 0))
    .slice(0, limit)
    .map(([, s]) => view(s))
}

function get(id) {
  load()
  const s = db.series[id]
  return s ? view(s) : null
}

/** link mp4 còn hạn của một tập, hoặc '' */
function freeEpisode(id, ep) {
  load()
  const e = db.eps[id]?.[ep]
  return e && Date.now() - e.at < EP_TTL ? e.mp4 : ''
}

function status() {
  load()
  const st = loadState()
  return {
    at: db.at,
    series: Object.keys(db.series).length,
    withFree: Object.keys(db.eps).length,
    running,
    // chẩn đoán: vì sao danh mục còn trống
    phase: running ? st.phase : '',
    attemptAt: st.attemptAt || 0,
    okAt: st.okAt || 0,
    error: st.error || '',
    progress: running && st.total ? `${st.done}/${st.total}` : '',
    feed: st.feed || null,
    dataDir: DATA_DIR,
  }
}

module.exports = {
  start, crawl, trigger,
  list, search, get, freeEpisode, status,
  _reset: () => (db = null), parseJsonBig,
}
