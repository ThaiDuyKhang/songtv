'use strict'
/**
 * Thương hiệu, meta, SEO của web SóngTV — sửa ở Cài đặt (tài khoản quản trị), dùng cho:
 *   - giao diện web (tên, khẩu hiệu, logo, màu) và thẻ <title>/<meta> khi web chạy
 *   - Worker Cloudflare chèn sẵn meta vào HTML cho Google / Facebook / Zalo (họ không chạy JavaScript)
 * GET /site · POST /site (quản trị) · POST /site/upload {name, data: "data:image/...;base64,..."} · GET /site/file/<tên>
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const FILE = path.join(DATA_DIR, 'site.json')
const FILES = path.join(DATA_DIR, 'site-files')
const MAX_FILE = 1024 * 1024

const DEFAULTS = {
  name: 'Sóng',
  nameAccent: 'TV',
  tagline: '3.300+ kênh · 22 quốc gia',
  title: 'SóngTV — Xem truyền hình và Bilibili miễn phí',
  description:
    'SóngTV: xem hơn 3.300 kênh truyền hình Việt Nam, châu Á và Mỹ, cùng video, phim, anime Bilibili có phụ đề tiếng Việt. Không quảng cáo, dùng trên web, điện thoại và TV.',
  keywords: 'xem tivi online, truyền hình trực tuyến, VTV, HTV, kênh Việt Nam, Bilibili vietsub, phim ngắn, anime',
  siteUrl: '',
  logo: '',
  favicon: '',
  ogImage: '',
  themeColor: '#05070e',
  googleVerification: '',
  bingVerification: '',
  robots: 'index, follow',
  // Hero trang chủ (web + app): both | tv | movies · ảnh dọc: cover (phủ kín) | poster (poster bên phải) · zoom 1/0 · giây mỗi slide · số slide
  heroMode: 'both',
  heroFit: 'cover',
  heroZoom: '1',
  heroInterval: '8',
  heroCount: '10',
  // Nội dung Bilibili (quản trị): các hàng được lấy từ Bilibili, cách nhau dấu phẩy; rỗng = chỉ kênh đang theo dõi
  biliRows: 'recommend,timeline,kw:lồng tiếng,kw:phim ngắn,kw:vietsub,kw:hoạt hình,kw:hài hước,kw:âm nhạc',
  biliSearch: '1',
  // Phim ngắn PineDrama: 1 bật / 0 tắt (ẩn trên web + app, cầu nối không gọi API)
  pineDrama: '1',
  epg: '1',
}
const KEYS = Object.keys(DEFAULTS)
const LIMITS = { description: 300, keywords: 400, title: 120, biliRows: 600 }

function read() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }
  } catch {
    return { ...DEFAULTS }
  }
}

let memo = { at: 0, data: null }
/** Đọc cấu hình (giữ 10 giây để cầu nối không đọc file mỗi yêu cầu). */
function get() {
  if (!memo.data || Date.now() - memo.at > 10000) memo = { at: Date.now(), data: read() }
  return memo.data
}

function save(body) {
  const cur = read()
  for (const k of KEYS) {
    if (body[k] === undefined) continue
    const v = String(body[k] ?? '').trim()
    cur[k] = v.slice(0, LIMITS[k] || 200)
  }
  if (cur.themeColor && !/^#[0-9a-f]{3,8}$/i.test(cur.themeColor)) cur.themeColor = DEFAULTS.themeColor
  if (!['both', 'tv', 'movies'].includes(cur.heroMode)) cur.heroMode = DEFAULTS.heroMode
  if (!['cover', 'poster'].includes(cur.heroFit)) cur.heroFit = DEFAULTS.heroFit
  cur.heroZoom = cur.heroZoom === '0' ? '0' : '1'
  cur.heroInterval = String(Math.min(30, Math.max(3, parseInt(cur.heroInterval, 10) || 8)))
  cur.biliSearch = cur.biliSearch === '0' ? '0' : '1'
  cur.pineDrama = cur.pineDrama === '0' ? '0' : '1'
  cur.epg = cur.epg === '0' ? '0' : '1'
  cur.heroCount = String(Math.min(20, Math.max(2, parseInt(cur.heroCount, 10) || 10)))
  for (const k of ['siteUrl', 'logo', 'favicon', 'ogImage']) {
    if (cur[k] && !/^(https?:\/\/|\/site\/file\/)/.test(cur[k])) throw Object.assign(new Error(`"${k}" phải là địa chỉ http(s)`), { status: 400 })
  }
  cur.siteUrl = cur.siteUrl.replace(/\/+$/, '')
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(FILE, JSON.stringify(cur, null, 2))
  memo = { at: Date.now(), data: cur }
  return cur
}

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', gif: 'image/gif' }

/** Lưu ảnh tải lên (logo, favicon, ảnh chia sẻ) → trả về đường dẫn /site/file/<tên>. */
function upload(body) {
  const m = /^data:image\/(png|jpe?g|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''))
  if (!m) throw Object.assign(new Error('Chỉ nhận ảnh PNG, JPG, WEBP, SVG, ICO, GIF'), { status: 400 })
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > MAX_FILE) throw Object.assign(new Error('Ảnh tối đa 1 MB'), { status: 413 })
  const ext = { 'svg+xml': 'svg', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico', jpeg: 'jpg' }[m[1]] || m[1]
  const kind = /^(logo|favicon|og)$/.test(body.name) ? body.name : 'img'
  const name = `${kind}-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12)}.${ext}`
  fs.mkdirSync(FILES, { recursive: true })
  fs.writeFileSync(path.join(FILES, name), buf)
  return { url: `/site/file/${name}` }
}

function sendFile(res, name, setCors) {
  if (!/^[a-z]+-[a-f0-9]{12}\.(png|jpg|webp|svg|ico|gif)$/.test(name)) return false
  const file = path.join(FILES, name)
  if (!fs.existsSync(file)) return false
  setCors(res)
  res.writeHead(200, {
    'Content-Type': TYPES[name.split('.').pop()] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
    // ảnh SVG tải lên: không cho chạy script
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff',
  })
  fs.createReadStream(file).pipe(res)
  return true
}

module.exports = { get, save, upload, sendFile, DEFAULTS }
