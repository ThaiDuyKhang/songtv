'use strict'
/**
 * Cập nhật app Android: đọc Releases của repo GitHub (repo private → cần token chỉ đọc đặt trên VPS).
 *   GITHUB_TOKEN (hoặc file data/github_token) = token fine-grained, chỉ quyền "Contents: Read-only" cho repo SóngTV
 *   GITHUB_REPO  = ThaiDuyKhang/songtv (mặc định)
 * GET /app/latest → { versionName, versionCode, tag, size, notes, published }
 * GET /app/apk?tag=android-v2.3.0 → tải file APK (chuyển tiếp từ GitHub)
 */
const { Readable } = require('node:stream')

const REPO = process.env.GITHUB_REPO || 'ThaiDuyKhang/songtv'
const fs = require('node:fs')
const path = require('node:path')
// Token: biến môi trường GITHUB_TOKEN, hoặc file data/github_token (thư mục data/ không lên git)
function readToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim()
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
  try {
    return fs.readFileSync(path.join(dir, 'github_token'), 'utf8').trim()
  } catch {
    return ''
  }
}
let cache = { at: 0, data: null }

function gh(path, accept = 'application/vnd.github+json') {
  const headers = { Accept: accept, 'User-Agent': 'songtv-bridge', 'X-GitHub-Api-Version': '2022-11-28' }
  const token = readToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return fetch(`https://api.github.com/repos/${REPO}${path}`, { headers, redirect: 'follow' })
}

class AppError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}

/** a mới hơn b? So versionCode (nếu cả hai có), không thì so từng số của versionName (2.12.1 > 2.9.0). */
function newer(a, b) {
  if (a.versionCode && b.versionCode && a.versionCode !== b.versionCode) return a.versionCode > b.versionCode
  const x = a.versionName.split('.').map(Number)
  const y = b.versionName.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0)
    if (d) return d > 0
  }
  return false
}

/** Bản APK mới nhất trên nhánh chính (bỏ bản thử nghiệm / ảnh thử). */
async function latest() {
  if (cache.data && Date.now() - cache.at < 5 * 60 * 1000) return cache.data
  const r = await gh('/releases?per_page=100')
  if (r.status === 404 || r.status === 401) {
    throw new AppError(
      readToken() ? 'Token GitHub không đọc được repo (kiểm tra quyền Contents: Read)' : 'Repo private: cầu nối cần biến GITHUB_TOKEN để đọc Releases',
      503,
    )
  }
  if (!r.ok) throw new AppError(`GitHub trả lỗi ${r.status}`)
  const list = await r.json()
  // GitHub không xếp theo thời gian (2.9.0 có thể đứng trước 2.12.1) → tự chọn bản có versionCode / số phiên bản lớn nhất
  let best = null
  for (const rel of list) {
    const m = /^android-v(\d+(?:\.\d+)*)$/.exec(rel.tag_name || '')
    if (!m || rel.draft || rel.prerelease) continue
    const asset = (rel.assets || []).find((a) => a.name.endsWith('.apk'))
    if (!asset) continue
    // versionCode ghi trong phần mô tả ("versionCode: 18"); bản cũ ghi trong ngoặc ở tiêu đề
    const code = Number((/versionCode:\s*(\d+)/i.exec(rel.body || '') || /\((\d+)\)\s*$/.exec(rel.name || '') || [])[1]) || 0
    const data = {
      versionName: m[1],
      versionCode: code,
      tag: rel.tag_name,
      name: asset.name,
      size: asset.size,
      assetId: asset.id,
      notes: rel.body || '',
      published: rel.published_at,
    }
    if (!best || newer(data, best)) best = data
  }
  if (best) {
    cache = { at: Date.now(), data: best }
    return best
  }
  throw new AppError('Chưa có bản APK nào trên Releases', 404)
}

async function sendApk(res, tag) {
  const info = await latest()
  if (tag && tag !== info.tag) throw new AppError('Chỉ tải được bản mới nhất', 404)
  const r = await gh(`/releases/assets/${info.assetId}`, 'application/octet-stream')
  if (!r.ok || !r.body) throw new AppError(`Không tải được APK từ GitHub (${r.status})`)
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': r.headers.get('content-length') || info.size,
    'Content-Disposition': `attachment; filename="${info.name}"`,
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no',
  })
  Readable.fromWeb(r.body).pipe(res)
}

module.exports = { latest, sendApk, AppError }
