#!/usr/bin/env node
/**
 * Cầu nối Bilibili live — chạy trên VPS của bạn.
 *
 * Vì sao cần: API của Bilibili (api.live.bilibili.com) không gửi header CORS,
 * nên trình duyệt không cho web ở tên miền khác gọi thẳng. Cầu nối này đứng giữa:
 * web gọi nó → nó gọi Bilibili → trả JSON kèm header CORS.
 *
 * Chạy:   node server.js            (mặc định cổng 8899)
 *         PORT=9000 node server.js
 * Kiểm tra: curl http://127.0.0.1:8899/health
 *
 * Không cần cài thêm gói nào (chỉ dùng module có sẵn của Node >= 18).
 */
'use strict'

const http = require('node:http')
const https = require('node:https')
const zlib = require('node:zlib')

const PORT = Number(process.env.PORT || 8899)
const UPSTREAM = 'api.live.bilibili.com'
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 12000)

/** Chỉ cho phép các nhóm đường dẫn thật sự cần cho việc xem live. */
const ALLOW = [
  /^\/room\/v1\/room\/(get_user_recommend|get_info|get_status_info_by_uids)\b/,
  /^\/xlive\/web-room\/v2\/index\/getRoomPlayInfo\b/,
  /^\/xlive\/web-room\/v1\/index\/getRoomPlayInfo\b/,
  /^\/room\/v1\/(area|room)\//,
  /^\/live\/user\/v1\/get_multiple\b/,
  /^\/index\/getHotList\b/,
]

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Accept')
  res.setHeader('Access-Control-Max-Age', '86400')
}

function sendJSON(res, code, body) {
  const text = JSON.stringify(body)
  setCors(res)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

function upstream(urlPath, res) {
  const req = https.request(
    {
      host: UPSTREAM,
      path: urlPath,
      method: 'GET',
      timeout: TIMEOUT_MS,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Referer: 'https://live.bilibili.com/',
        Origin: 'https://live.bilibili.com',
        Accept: 'application/json, text/plain, */*',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'zh-CN,zh;q=0.9,vi;q=0.8,en;q=0.7',
      },
    },
    (up) => {
      let stream = up
      const enc = String(up.headers['content-encoding'] || '')
      if (enc.includes('br')) stream = up.pipe(zlib.createBrotliDecompress())
      else if (enc.includes('gzip')) stream = up.pipe(zlib.createGunzip())
      else if (enc.includes('deflate')) stream = up.pipe(zlib.createInflate())

      const chunks = []
      let bytes = 0
      stream.on('data', (c) => {
        bytes += c.length
        if (bytes > 8 * 1024 * 1024) {
          up.destroy()
          return
        }
        chunks.push(c)
      })
      stream.on('end', () => {
        const body = Buffer.concat(chunks)
        setCors(res)
        res.writeHead(up.statusCode || 502, {
          'Content-Type': up.headers['content-type'] || 'application/json; charset=utf-8',
          'Content-Length': body.length,
          'Cache-Control': 'no-store',
        })
        res.end(body)
      })
      stream.on('error', () => sendJSON(res, 502, { code: -1, message: 'upstream decode error' }))
    },
  )

  req.on('timeout', () => req.destroy(new Error('timeout')))
  req.on('error', (e) => sendJSON(res, 502, { code: -1, message: String(e.message || e) }))
  req.end()
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    setCors(res)
    res.writeHead(204)
    res.end()
    return
  }
  if (req.method !== 'GET') {
    sendJSON(res, 405, { code: -1, message: 'method not allowed' })
    return
  }

  let url
  try {
    url = new URL(req.url, 'http://localhost')
  } catch {
    sendJSON(res, 400, { code: -1, message: 'bad url' })
    return
  }

  // Cho phép gắn sau nginx ở các tiền tố này để khỏi phải sửa đường dẫn.
  let path = url.pathname.replace(/^\/(api|bili|bridge)(?=\/)/, '')

  if (path === '/health' || path === '/') {
    sendJSON(res, 200, { ok: true, upstream: UPSTREAM, now: new Date().toISOString() })
    return
  }

  if (!ALLOW.some((rx) => rx.test(path))) {
    sendJSON(res, 403, { code: -1, message: `path not allowed: ${path}` })
    return
  }

  const qs = url.search ? url.search : ''
  upstream(path + qs, res)
})

server.keepAliveTimeout = 30000
server.listen(PORT, () => {
  console.log(`[bilibili-bridge] http://0.0.0.0:${PORT} -> https://${UPSTREAM}`)
})
