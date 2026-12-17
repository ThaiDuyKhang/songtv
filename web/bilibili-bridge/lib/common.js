'use strict'
/** Hàm nhỏ dùng chung cho tv.js / cn.js: chuẩn hoá thẻ video, kênh, thời lượng… */

const stripHtml = (s) =>
  String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()

/** Ảnh: thêm https cho link dạng //..., đổi http thành https. */
const img = (s) => {
  const t = String(s || '').trim()
  if (!t) return ''
  if (t.startsWith('//')) return `https:${t}`
  return t.replace(/^http:\/\//, 'https://')
}

/** 75 → "1:15", "05:12" giữ nguyên. */
function duration(v) {
  if (v == null || v === '') return ''
  if (typeof v === 'string' && /:/.test(v)) return v
  const n = Math.round(Number(v))
  if (!Number.isFinite(n) || n <= 0) return ''
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  const s = n % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

/** 12345 → "12.3K"; chuỗi có sẵn ("1.2M") giữ nguyên. */
function count(v) {
  if (v == null || v === '') return ''
  if (typeof v === 'string' && !/^\d+$/.test(v)) return v
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)}亿`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return String(n)
}

const str = (v) => (v == null ? '' : String(v))

/** Lấy giá trị đầu tiên khác rỗng. */
function pick(...vals) {
  for (const v of vals) if (v != null && v !== '') return v
  return undefined
}

/** Ưu tiên luồng H.264 (trình duyệt nào cũng phát được), bỏ trùng chất lượng. */
function preferAvc(list) {
  const avc = list.filter((r) => /^avc/i.test(r.codecs || ''))
  const base = avc.length ? avc : list
  const seen = new Set()
  return base
    .filter((r) => {
      const k = r.id
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0))
}

module.exports = { stripHtml, img, duration, count, str, pick, preferAvc }

/** Chạy fn cho từng phần tử, tối đa `limit` việc cùng lúc. */
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length)
  let i = 0
  const worker = async () => {
    while (i < list.length) {
      const k = i++
      out[k] = await fn(list[k], k)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker))
  return out
}

/** Thời điểm đăng: số giây/mili-giây hoặc chuỗi ngày → mili-giây (0 nếu không đọc được). */
function toTs(v) {
  if (v == null || v === '') return 0
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const n = Number(v)
    return n > 1e12 ? n : n > 1e9 ? n * 1000 : 0
  }
  const t = Date.parse(String(v))
  return Number.isFinite(t) ? t : 0
}

module.exports.mapLimit = mapLimit
module.exports.toTs = toTs
