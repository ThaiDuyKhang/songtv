'use strict'
/**
 * Gọi máy chủ Bilibili từ phía cầu nối: giải nén, gom cookie, chuyển hướng có kiểm soát.
 * Chỉ dùng module có sẵn của Node.
 */
const https = require('node:https')
const http = require('node:http')
const zlib = require('node:zlib')

const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 12000)
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

class UpstreamError extends Error {
  constructor(message, status = 502, code = -1) {
    super(message)
    this.status = status
    this.code = code
  }
}

function decode(res) {
  const enc = String(res.headers['content-encoding'] || '')
  if (enc.includes('br')) return res.pipe(zlib.createBrotliDecompress())
  if (enc.includes('gzip')) return res.pipe(zlib.createGunzip())
  if (enc.includes('deflate')) return res.pipe(zlib.createInflate())
  return res
}

/** Gom các dòng Set-Cookie thành { tên: giá trị } (bỏ cookie bị xoá). */
function parseSetCookie(list) {
  const out = {}
  for (const line of [].concat(list || [])) {
    const pair = String(line).split(';')[0]
    const i = pair.indexOf('=')
    if (i <= 0) continue
    const k = pair.slice(0, i).trim()
    const v = pair.slice(i + 1).trim()
    if (!v || v === 'deleted') continue
    out[k] = v
  }
  return out
}

/** "a=1; b=2" <-> { a: '1', b: '2' } */
function cookieToObj(str) {
  const out = {}
  for (const part of String(str || '').split(';')) {
    const i = part.indexOf('=')
    if (i <= 0) continue
    const k = part.slice(0, i).trim()
    const v = part.slice(i + 1).trim()
    if (k && v) out[k] = v
  }
  return out
}
function objToCookie(obj) {
  return Object.entries(obj || {})
    .filter(([k, v]) => k && v)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
}

/**
 * Một request GET/POST, trả về { status, headers, body (Buffer), cookies, location }.
 * Không tự đi theo chuyển hướng — nơi gọi tự quyết (để kiểm tra tên miền).
 */
function request(url, opts = {}) {
  const u = typeof url === 'string' ? new URL(url) : url
  const lib = u.protocol === 'http:' ? http : https
  const headers = {
    'User-Agent': UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Encoding': 'gzip, deflate, br',
    'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8,zh-CN;q=0.7',
    ...(opts.headers || {}),
  }
  if (opts.cookie) headers.Cookie = opts.cookie
  let payload = null
  if (opts.form) {
    payload = Buffer.from(new URLSearchParams(opts.form).toString())
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    headers['Content-Length'] = payload.length
  }
  const maxBytes = opts.maxBytes || 8 * 1024 * 1024

  return new Promise((resolve, reject) => {
    const req = lib.request(
      u,
      { method: opts.method || (payload ? 'POST' : 'GET'), headers, timeout: opts.timeout || TIMEOUT_MS },
      (res) => {
        const stream = opts.raw ? res : decode(res)
        const chunks = []
        let bytes = 0
        stream.on('data', (c) => {
          bytes += c.length
          if (bytes > maxBytes) {
            // Đủ dữ liệu cần dùng (ví dụ khi dò đầu file), dừng tải.
            chunks.push(c)
            res.destroy()
            finish()
            return
          }
          chunks.push(c)
        })
        let done = false
        const finish = () => {
          if (done) return
          done = true
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
            cookies: parseSetCookie(res.headers['set-cookie']),
            location: res.headers.location ? new URL(res.headers.location, u).toString() : '',
          })
        }
        stream.on('end', finish)
        stream.on('close', finish)
        stream.on('error', (e) => (done ? undefined : reject(new UpstreamError(`decode: ${e.message}`))))
      },
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', (e) => reject(new UpstreamError(String(e.message || e))))
    if (payload) req.write(payload)
    req.end()
  })
}

/** GET JSON. Ném lỗi nếu không phải JSON. */
async function getJSON(url, opts = {}) {
  const r = await request(url, opts)
  let json
  try {
    json = JSON.parse(r.body.toString('utf8'))
  } catch {
    throw new UpstreamError(`upstream HTTP ${r.status}, không phải JSON`, 502)
  }
  return { json, cookies: r.cookies, status: r.status, headers: r.headers }
}

/** Kiểm tra tên miền theo danh sách hậu tố. */
function hostAllowed(host, suffixes) {
  const h = String(host || '').toLowerCase()
  return suffixes.some((s) => h === s || h.endsWith(`.${s}`))
}

module.exports = {
  UA,
  UpstreamError,
  request,
  getJSON,
  parseSetCookie,
  cookieToObj,
  objToCookie,
  hostAllowed,
}
