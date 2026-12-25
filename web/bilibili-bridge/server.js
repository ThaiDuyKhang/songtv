#!/usr/bin/env node
/**
 * Cầu nối Bilibili — chạy trên VPS của bạn.
 *
 * Vì sao cần: API của Bilibili không gửi header CORS, CDN video đòi Referer của
 * Bilibili, tìm kiếm cần ký WBI… nên trình duyệt không gọi thẳng được. Cầu nối
 * đứng giữa: web gọi nó → nó gọi Bilibili → trả JSON kèm header CORS.
 *
 * Chạy:   node server.js            (mặc định cổng 8899)
 *         PORT=9000 node server.js
 *         DATA_DIR=/var/lib/bili node server.js   (nơi lưu phiên đăng nhập)
 * Kiểm tra: curl http://127.0.0.1:8899/health
 *
 * Không cần cài thêm gói nào (chỉ dùng module có sẵn của Node >= 18).
 *
 * Nhóm đường dẫn:
 *   /room/..., /xlive/...        live Bilibili (chuyển nguyên JSON của api.live.bilibili.com)
 *   /tv/<việc>                    bilibili.tv  (bản quốc tế)
 *   /cn/<việc>                    bilibili.com (bản Trung Quốc)
 *      home | search?q= | video | play | mpd | stream?u= | me | login/qr | login/poll?key=
 *      login/cookie (POST) | logout (POST) | following | channel?mid= | favs | fav?id= | later (chỉ cn)
 *   /resolve?url=                 mở link rút gọn b23.tv / bili.im
 */
'use strict'

const http = require('node:http')
const https = require('node:https')
const zlib = require('node:zlib')
const { UpstreamError, request, hostAllowed } = require('./lib/http')
const session = require('./lib/session')
const appUpdate = require('./lib/app')
const accounts = require('./lib/accounts')
const siteCfg = require('./lib/site')
const pineDrama = require('./lib/pinedrama')
const epg = require('./lib/epg')
epg.start() // lịch phát sóng: tải XMLTV nền
require('./lib/pdtt').start() // danh mục PineDrama tự cào nền (mỗi 4 giờ)
const media = require('./lib/media')
const tv = require('./lib/tv')
const cn = require('./lib/cn')

const PORT = Number(process.env.PORT || 8899)
const LIVE_UPSTREAM = 'api.live.bilibili.com'
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 12000)
const SITES = { tv, cn }

/**
 * Chỉ cho các web này gọi cầu nối (cách nhau bằng dấu phẩy), ví dụ:
 *   ALLOW_ORIGINS=https://songtv.tenmiencuaban.com,https://songtv.ten.workers.dev
 * Bỏ trống = cho mọi web (như bản cũ).
 */
const ALLOW_ORIGINS = String(process.env.ALLOW_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean)

/** Live: chỉ cho phép các nhóm đường dẫn thật sự cần cho việc xem live. */
const ALLOW = [
  /^\/room\/v1\/room\/(get_user_recommend|get_info|get_status_info_by_uids)\b/,
  /^\/xlive\/web-room\/v2\/index\/getRoomPlayInfo\b/,
  /^\/xlive\/web-room\/v1\/index\/getRoomPlayInfo\b/,
  /^\/room\/v1\/(area|room)\//,
  /^\/live\/user\/v1\/get_multiple\b/,
  /^\/index\/getHotList\b/,
]

function originAllowed(origin) {
  return !ALLOW_ORIGINS.length || !origin || ALLOW_ORIGINS.includes(origin)
}

function setCors(res) {
  const origin = res.reqOrigin || ''
  if (!ALLOW_ORIGINS.length) res.setHeader('Access-Control-Allow-Origin', '*')
  else if (origin && ALLOW_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Accept,Range,X-Bili-Sid,Authorization')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length,Content-Range,Accept-Ranges')
  res.setHeader('Access-Control-Max-Age', '86400')
}

function sendJSON(res, code, body) {
  const text = JSON.stringify(body)
  setCors(res)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

function sendError(res, e) {
  const status = e instanceof UpstreamError ? e.status : 500
  const code = e instanceof UpstreamError ? e.code : -1
  if (!(e instanceof UpstreamError)) console.error('[bilibili-bridge]', e)
  sendJSON(res, status, { code, message: String(e.message || e) })
}

/** Live: chuyển nguyên JSON từ api.live.bilibili.com (giữ như bản cũ). */
function liveUpstream(urlPath, res) {
  const req = https.request(
    {
      host: LIVE_UPSTREAM,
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

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        req.destroy()
        resolve({})
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      try {
        resolve(JSON.parse(text || '{}'))
      } catch {
        resolve(Object.fromEntries(new URLSearchParams(text)))
      }
    })
    req.on('error', () => resolve({}))
  })
}

/** Link rút gọn → link đầy đủ (chỉ đi theo chuyển hướng trong họ tên miền Bilibili). */
const SHORT_HOSTS = ['b23.tv', 'bili2233.cn', 'bili.im', 'bili22.cn', 'bili33.cn']
const FINAL_HOSTS = ['bilibili.com', 'bilibili.tv', 'biliintl.com', ...SHORT_HOSTS]
async function resolveShort(raw) {
  let cur = new URL(raw)
  if (!hostAllowed(cur.hostname, SHORT_HOSTS)) throw new UpstreamError('Chỉ mở được link b23.tv / bili.im', 400)
  for (let i = 0; i < 5; i++) {
    const r = await request(cur, { method: 'GET', maxBytes: 64 * 1024, headers: { Accept: 'text/html' } })
    if (!r.location) break
    const next = new URL(r.location)
    if (!hostAllowed(next.hostname, FINAL_HOSTS)) throw new UpstreamError('Link chuyển tới trang lạ', 400)
    cur = next
    if (!hostAllowed(cur.hostname, SHORT_HOSTS)) break
  }
  return { url: cur.toString() }
}

async function diagnose(mod, ctx) {
  const out = { now: new Date().toISOString(), loggedIn: !!session.get(ctx.sid, mod.SITE), node: process.version }
  const t = () => Date.now()
  let t0 = t()
  try {
    const me = await mod.handlers.me(ctx)
    out.account = me.login ? me.user?.name : 'chưa đăng nhập'
  } catch (e) {
    out.account = `lỗi: ${e.message}`
  }
  if (mod.api) {
    try {
      const d = await mod.api('/web/v2/home/recommend', { pn: 1, ps: 4 }, ctx)
      out.recommend = `OK (${(d.cards || []).length} thẻ)`
    } catch (e) {
      out.recommend = `lỗi mã ${e.code}: ${e.message}`
    }
  }
  if (!ctx.query.aid && !ctx.query.ep && !ctx.query.id) {
    out.hint = 'Thêm ?aid=<số video> để kiểm tra luồng phát'
    return out
  }
  t0 = t()
  let play
  try {
    play = await mod.handlers.play(ctx)
  } catch (e) {
    out.play = `lỗi: ${e.message}`
    return out
  }
  out.play = {
    ms: t() - t0,
    duration: play.duration,
    locked: play.locked,
    video: play.video.map((v) => ({ id: v.id, label: v.label, codecs: v.codecs, init: v.init, index: v.index, host: new URL(v.url).host })),
    audio: play.audio.map((a) => ({ id: a.id, codecs: a.codecs, init: a.init, index: a.index, host: new URL(a.url).host })),
  }
  const rep = play.video[play.video.length - 1] || play.mp4?.[0]
  if (!rep) return out
  t0 = t()
  out.probe = await media.probe(rep.url, mod.REFERER).catch((e) => `lỗi: ${e.message}`)
  out.probeMs = t() - t0
  t0 = t()
  try {
    const r = await request(rep.url, {
      raw: true,
      maxBytes: 4096,
      headers: { Range: 'bytes=0-4095', Referer: mod.REFERER, Accept: '*/*', 'Accept-Encoding': 'identity' },
    })
    out.cdn = { status: r.status, bytes: r.body.length, contentRange: r.headers['content-range'] || '', ms: t() - t0 }
  } catch (e) {
    out.cdn = `lỗi: ${e.message}`
  }
  return out
}

async function handleSite(site, action, req, res, url) {
  const mod = SITES[site]
  const sid = String(req.headers['x-bili-sid'] || url.searchParams.get('sid') || '')
  const query = Object.fromEntries(url.searchParams)

  // Chuyển tiếp luồng video/ảnh (dash.js hoặc thẻ <video> tải trực tiếp)
  if (action === 'stream') {
    media.pipeStream(req, res, media.unb64(query.u), mod.REFERER, setCors)
    return
  }

  // Kiểm tra từng bước khi video không phát được: mở trên trình duyệt rồi gửi kết quả cho người hỗ trợ
  if (action === 'diag') {
    sendJSON(res, 200, { code: 0, data: await diagnose(mod, { sid, query, body: {} }) })
    return
  }

  // Manifest DASH dựng từ luồng phát: hình + tiếng tách riêng → 1 file MPD
  if (action === 'mpd') {
    try {
      const ctx = { sid, query, body: {} }
      const play = await mod.handlers.play(ctx)
      if (!play.video.length) throw new UpstreamError('Video này chỉ có MP4, không cần MPD', 404)
      const [video, audio] = await Promise.all([
        media.fillRanges(play.video, mod.REFERER),
        media.fillRanges(play.audio.slice(0, 2), mod.REFERER),
      ])
      if (!video.length) throw new UpstreamError('Không đọc được cấu trúc luồng video từ CDN', 502)
      const direct = query.proxy === '0'
      const xml = media.buildMpd({ duration: play.duration, video, audio }, (r) =>
        direct ? r.url.replace(/^http:\/\//, 'https://') : `stream?u=${media.b64(r.url)}`,
      )
      setCors(res)
      res.writeHead(200, { 'Content-Type': 'application/dash+xml; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(xml)
    } catch (e) {
      sendError(res, e)
    }
    return
  }

  const fn = mod.handlers[action]
  if (!fn) {
    sendJSON(res, 404, { code: -1, message: `không có việc ${site}/${action}` })
    return
  }
  const isWrite = action === 'login/cookie' || action === 'logout'
  if (isWrite && req.method !== 'POST') {
    sendJSON(res, 405, { code: -1, message: 'cần POST' })
    return
  }
  if ((action.startsWith('login') || isWrite) && !session.validSid(sid)) {
    sendJSON(res, 400, { code: -1, message: 'thiếu mã phiên (X-Bili-Sid)' })
    return
  }
  try {
    const body = req.method === 'POST' ? await readBody(req) : {}
    const data = await fn({ sid, query, body })
    sendJSON(res, 200, { code: 0, data })
  } catch (e) {
    sendError(res, e)
  }
}

const server = http.createServer(async (req, res) => {
  res.reqOrigin = String(req.headers.origin || '')
  // Trình duyệt luôn gửi Origin khi web gọi API; video/ảnh tải bằng thẻ <video> thì có thể không có.
  if (!originAllowed(res.reqOrigin)) {
    sendJSON(res, 403, { code: -1, message: 'origin not allowed' })
    return
  }
  if (req.method === 'OPTIONS') {
    setCors(res)
    res.writeHead(204)
    res.end()
    return
  }
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'HEAD') {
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
  const path = url.pathname.replace(/^\/(api|bili|bridge)(?=\/)/, '')

  if (path === '/health' || path === '/') {
    sendJSON(res, 200, {
      ok: true,
      upstream: LIVE_UPSTREAM,
      features: ['live', 'tv', 'cn', 'mpd', 'stream', 'login', 'home2', 'feed', 'diag', 'app', 'acc', 'feedof', 'site', 'pd', 'epg'],
      now: new Date().toISOString(),
    })
    return
  }

  // Cập nhật app Android (đọc Releases GitHub bằng GITHUB_TOKEN đặt trên VPS)
  // Thương hiệu / meta / SEO của web (sửa ở Cài đặt, tài khoản quản trị)
  // Phim ngắn PineDrama
  if (path.startsWith('/pd/')) {
    await pineDrama.handle(req, res, path, Object.fromEntries(url.searchParams), { sendJSON, setCors })
    return
  }

  if (path.startsWith('/epg/')) {
    await epg.handle(req, res, path, Object.fromEntries(url.searchParams), { sendJSON, setCors })
    return
  }

  if (path === '/site' || path === '/site/upload') {
    try {
      if (req.method === 'POST') {
        const body = await readBody(req, path === '/site/upload' ? 2 * 1024 * 1024 : 64 * 1024)
        accounts.requireAdmin(req)
        sendJSON(res, 200, { code: 0, data: path === '/site' ? siteCfg.save(body) : siteCfg.upload(body) })
      } else {
        sendJSON(res, 200, { code: 0, data: { ...siteCfg.get(), canEdit: accounts.isAdminReq(req) } })
      }
    } catch (e) {
      sendJSON(res, e.status || 500, { code: -1, message: e.message })
    }
    return
  }
  if (path.startsWith('/site/file/')) {
    if (!siteCfg.sendFile(res, path.slice('/site/file/'.length), setCors)) sendJSON(res, 404, { code: -1, message: 'không có ảnh' })
    return
  }

  // Tài khoản SóngTV: đồng bộ yêu thích, đã xem, vị trí xem, kênh Bilibili theo dõi… giữa các thiết bị
  const acc = path.match(/^\/acc\/([a-z]+)$/)
  if (acc) {
    try {
      const body = req.method === 'POST' ? await readBody(req, 4 * 1024 * 1024) : {}
      const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '')
      sendJSON(res, 200, { code: 0, data: await accounts.handle(acc[1], req, body, ip) })
    } catch (e) {
      sendJSON(res, e.status || 500, { code: -1, message: e.message })
    }
    return
  }

  if (path === '/app/latest' || path === '/app/apk') {
    try {
      if (path === '/app/latest') sendJSON(res, 200, { code: 0, data: await appUpdate.latest() })
      else await appUpdate.sendApk(res, url.searchParams.get('tag') || '')
    } catch (e) {
      if (res.headersSent) res.destroy()
      else sendJSON(res, e.status || 502, { code: -1, message: e.message })
    }
    return
  }

  const site = path.match(/^\/(tv|cn)\/([a-z]+(?:\/[a-z]+)?)$/)
  if (site) {
    await handleSite(site[1], site[2], req, res, url)
    return
  }

  if (path === '/resolve') {
    try {
      sendJSON(res, 200, { code: 0, data: await resolveShort(url.searchParams.get('url') || '') })
    } catch (e) {
      sendError(res, e instanceof TypeError ? new UpstreamError('Link không hợp lệ', 400) : e)
    }
    return
  }

  if (req.method !== 'GET') {
    sendJSON(res, 405, { code: -1, message: 'method not allowed' })
    return
  }
  if (!ALLOW.some((rx) => rx.test(path))) {
    sendJSON(res, 403, { code: -1, message: `path not allowed: ${path}` })
    return
  }

  const qs = url.search ? url.search : ''
  liveUpstream(path + qs, res)
})

server.keepAliveTimeout = 30000
server.listen(PORT, () => {
  console.log(`[bilibili-bridge] http://0.0.0.0:${PORT}  (live + bilibili.tv + bilibili.com)`)
  if (ALLOW_ORIGINS.length) console.log(`[bilibili-bridge] chỉ nhận từ: ${ALLOW_ORIGINS.join(', ')}`)
})
