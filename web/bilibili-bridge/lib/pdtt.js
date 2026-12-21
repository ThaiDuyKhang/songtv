'use strict'
/**
 * Danh mục PineDrama lấy thẳng từ API công khai của app (com.ss.android.ttmd.video 48.3.3):
 *   - /aweme/v1/search/drama/         → danh mục phim (JSON, không cần đăng nhập)
 *   - /tiktok/md/mini_drama/feed/v1/  → tập miễn phí có link mp4 (protobuf, không cần đăng nhập)
 * Chạy nền mỗi 4 giờ, lưu DATA_DIR/pd-catalog.json. Không dùng token tài khoản / không lấy tập trả phí.
 * Chỉ phát các tập có link miễn phí (phát thẳng từ CDN TikTok).
 */
const fs = require('node:fs')
const path = require('node:path')
const proto = require('./pdproto')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const FILE = () => path.join(DATA_DIR, 'pd-catalog.json')
const LOCK = () => path.join(DATA_DIR, 'pd-catalog.lock')
const HOST = process.env.PDTT_HOST || 'https://api-normal.tiktokv.com'
const UA = 'com.ss.android.ttmd.video/480303 (Linux; U; Android 13; en_US; Pixel 6; Build/TQ3A.230805.001)'
const HOUR = 3600e3
const EP_TTL = 3 * HOUR // link mp4 TikTok sống vài giờ
const REFRESH = 4 * HOUR

const KEYWORDS = [
  // tiếng Việt
  'tổng tài', 'trọng sinh', 'báo thù', 'hôn nhân', 'ly hôn', 'xuyên không', 'cung đấu', 'thiên kim', 'mẹ đơn thân', 'chiến thần',
  'phim ngắn', 'ngôn tình', 'hào môn', 'sủng thê', 'người sói',
  // tiếng Anh
  'love', 'ceo', 'billionaire', 'revenge', 'marriage', 'divorce', 'secret', 'baby', 'werewolf', 'vampire', 'alpha', 'contract',
  'pregnant', 'mafia', 'royal', 'doctor', 'hidden identity', 'twins', 'tycoon', 'ex wife', 'rebirth', 'cinderella', 'boss',
  'heiress', 'dragon', 'return', 'military', 'system',
]
const REGIONS = [
  { region: 'VN', language: 'vi' },
  { region: 'US', language: 'en' },
]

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
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), 25000)
  try {
    const r = await fetch(`${HOST}${p}?${qs}`, { headers: { 'User-Agent': UA, Accept: binary ? '*/*' : 'application/json' }, signal: ac.signal })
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

// ------------------------------------------------------------------ dữ liệu
let db = null // { at, series: {cid: {...}}, eps: {cid: {ep: {mp4, vtt, dur, at}}} }

function load() {
  if (db) return db
  try {
    db = JSON.parse(fs.readFileSync(FILE(), 'utf8'))
  } catch {
    db = { at: 0, series: {}, eps: {} }
  }
  db.series ||= {}
  db.eps ||= {}
  return db
}

function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = FILE() + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(db))
    fs.renameSync(tmp, FILE())
  } catch (e) {
    console.error('[pdtt] lưu lỗi', e.message)
  }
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
  if (!s.title) return false
  // ưu tiên bản tiếng Việt nếu đã có
  if (cur && cur.lang === 'vi' && lang !== 'vi') db.series[cid] = { ...s, title: cur.title, desc: cur.desc || s.desc, tags: cur.tags.length ? cur.tags : s.tags, lang: 'vi', cover: s.cover || cur.cover }
  else db.series[cid] = { ...cur, ...s, cover: s.cover || cur?.cover || '' }
  return !cur
}

function addEpisode(it) {
  if (!it.collection_id || !it.mp4 || !it.episode) return false
  const cid = String(it.collection_id)
  db.eps[cid] ||= {}
  const isNew = !db.eps[cid][it.episode]
  db.eps[cid][it.episode] = { mp4: it.mp4, vtt: it.subtitles || '', dur: it.duration_ms || 0, at: Date.now() }
  if (!db.series[cid]) {
    db.series[cid] = {
      id: cid, title: (it.desc || '').replace(/[-\s#]*\d+\s*$/, '').trim() || 'Phim ngắn', cover: it.cover || '', episodes: it.total_episodes || 0,
      views: 0, categories: '', tags: [], desc: '', lang: 'en', seen: Date.now(),
    }
  } else if (it.total_episodes && !db.series[cid].episodes) db.series[cid].episodes = it.total_episodes
  return isNew
}

function prune() {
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
async function crawl(log = () => {}) {
  if (running) return
  // hai tiến trình cầu nối chạy cùng lúc (lúc deploy) → chỉ một bên cào
  try {
    const st = fs.statSync(LOCK())
    if (Date.now() - st.mtimeMs < 20 * 60e3) return
  } catch {}
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(LOCK(), String(process.pid))
  } catch {}
  running = true
  load()
  let added = 0
  let eps = 0
  try {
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
          }
          await sleep(250)
        }
      }
      try {
        const d = parseJsonBig((await request('/tiktok/v1/paid_content/mini_drama/guest_landing', { count: 20, cursor: 0 }, loc)).toString('utf8'))
        for (const x of d.collections || []) if (addSeries(x, loc.language)) added++
      } catch {}
    }
    // feed đổi nội dung theo lần gọi → quét nhiều lượt, nhiều vùng
    for (let pass = 0; pass < 4; pass++) {
      for (const region of ['VN', 'US', 'GB', 'BR', 'JP']) {
        try {
          const items = proto.parseFeed(await request('/tiktok/md/mini_drama/feed/v1/', { count: 12, cursor: 0 }, { region, language: region === 'VN' ? 'vi' : 'en', binary: true }))
          for (const it of items) if (addEpisode(it)) eps++
        } catch (e) {
          log(`feed ${region}: ${e.message}`)
        }
        await sleep(300)
      }
    }
    prune()
    db.at = Date.now()
    save()
    log(`xong: +${added} phim, +${eps} tập · tổng ${Object.keys(db.series).length} phim`)
  } finally {
    running = false
    try {
      fs.unlinkSync(LOCK())
    } catch {}
  }
}

let timer = null
function start() {
  if (timer || process.env.PDTT_OFF === '1') return
  const tick = () => {
    db = null // đọc lại (tiến trình kia có thể vừa cào)
    load()
    if (Date.now() - (db.at || 0) > REFRESH - 60e3) crawl((m) => console.log('[pdtt]', m)).catch((e) => console.error('[pdtt]', e.message))
  }
  setTimeout(tick, Number(process.env.PDTT_DELAY || 20000)).unref()
  timer = setInterval(tick, 30 * 60e3)
  timer.unref()
}

// ------------------------------------------------------------------ truy vấn
const bigCmp = (a, b) => (BigInt(b) > BigInt(a) ? 1 : BigInt(b) < BigInt(a) ? -1 : 0)

function view(s) {
  const now = Date.now()
  const freeEps = Object.entries(db.eps[s.id] || {}).filter(([, e]) => now - e.at < EP_TTL).map(([n]) => Number(n)).sort((a, b) => a - b)
  const free = freeEps.length
  return { id: s.id, title: s.title, cover: s.cover, episodes: s.episodes, views: s.views, categories: s.categories, tags: s.tags || [], desc: s.desc, hot: false, isNew: false, channel: '', free, freeEps }
}

/** tab: new (id lớn = mới, vì id TikTok chứa thời gian) | free (có tập xem miễn phí) | top (nhiều lượt xem) */
function list(tab, page = 1, size = 30) {
  load()
  let arr = Object.values(db.series)
  if (tab === 'free') arr = arr.filter((s) => db.eps[s.id])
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

/** link mp4 miễn phí còn hạn của một tập, hoặc '' */
function freeEpisode(id, ep) {
  load()
  const e = db.eps[id]?.[ep]
  return e && Date.now() - e.at < EP_TTL ? e.mp4 : ''
}

function status() {
  load()
  return { at: db.at, series: Object.keys(db.series).length, withFree: Object.keys(db.eps).length, running }
}

module.exports = { start, crawl, list, search, get, freeEpisode, status, _reset: () => (db = null), parseJsonBig }
