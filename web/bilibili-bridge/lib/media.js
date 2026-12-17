'use strict'
/**
 * Phần xử lý luồng video:
 *  - dò vị trí init/sidx trong file MP4 (để dựng DASH manifest),
 *  - dựng file MPD từ danh sách luồng hình + tiếng mà Bilibili trả về,
 *  - chuyển tiếp luồng video (có Range) cho trình duyệt khi CDN chặn tên miền lạ.
 */
const https = require('node:https')
const http = require('node:http')
const { UA, request, hostAllowed } = require('./http')

/** CDN video/ảnh của Bilibili (cả bản Trung Quốc lẫn quốc tế). */
const CDN_HOSTS = [
  'bilivideo.com',
  'bilivideo.cn',
  'akamaized.net',
  'hdslb.com',
  'biliimg.com',
  'bstarstatic.com',
  'bstarstatic.net',
  'biliintl.com',
  'bilibili.tv',
  'bilibili.com',
  'szbdyd.com',
  'bilicdn1.com',
  'bilicdn2.com',
]

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url')
const unb64 = (s) => Buffer.from(String(s || ''), 'base64url').toString('utf8')

// ---------------------------------------------------------------------------
// Dò cấu trúc MP4
// ---------------------------------------------------------------------------
const probeCache = new Map()
const PROBE_TTL = 6 * 3600 * 1000

function cacheKey(url) {
  try {
    const u = new URL(url)
    return u.host.replace(/^[^.]+/, '') + u.pathname // cùng file trên nhiều máy CDN
  } catch {
    return url
  }
}

/** Đọc các box cấp cao nhất trong đoạn đầu file → { init: '0-x', index: 'a-b' } hoặc null. */
function parseBoxes(buf) {
  let pos = 0
  let initEnd = -1
  let sidx = null
  while (pos + 8 <= buf.length) {
    let size = buf.readUInt32BE(pos)
    const type = buf.toString('latin1', pos + 4, pos + 8)
    if (size === 1) {
      if (pos + 16 > buf.length) break
      size = Number(buf.readBigUInt64BE(pos + 8))
    } else if (size === 0) {
      break
    }
    if (size < 8) break
    if (type === 'ftyp' || type === 'moov') initEnd = pos + size - 1
    if (type === 'sidx') {
      sidx = `${pos}-${pos + size - 1}`
      break
    }
    if (type === 'moof' || type === 'mdat') break
    pos += size
  }
  if (initEnd < 0 || !sidx) return null
  return { init: `0-${initEnd}`, index: sidx }
}

async function probe(url, referer) {
  const key = cacheKey(url)
  const hit = probeCache.get(key)
  if (hit && Date.now() - hit.at < PROBE_TTL) return hit.value
  let value = null
  try {
    const r = await request(url, {
      raw: true,
      maxBytes: 128 * 1024,
      timeout: 10000,
      headers: { Range: 'bytes=0-131071', Referer: referer, Accept: '*/*', 'Accept-Encoding': 'identity' },
    })
    if (r.status === 200 || r.status === 206) value = parseBoxes(r.body)
  } catch {
    value = null
  }
  if (probeCache.size > 3000) probeCache.clear()
  probeCache.set(key, { at: Date.now(), value })
  return value
}

/** Bổ sung init/index cho mọi luồng còn thiếu (dò song song). Luồng dò không được thì bỏ. */
async function fillRanges(reps, referer) {
  const out = await Promise.all(
    reps.map(async (r) => {
      if (r.init && r.index) return r
      for (const u of [r.url, ...(r.backups || [])]) {
        const found = await probe(u, referer)
        if (found) return { ...r, ...found }
      }
      return null
    }),
  )
  return out.filter(Boolean)
}

// ---------------------------------------------------------------------------
// Dựng MPD
// ---------------------------------------------------------------------------
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * @param {{duration:number, video:object[], audio:object[]}} play
 * @param {(rep:object)=>string} urlFor  địa chỉ phát cho từng luồng (trực tiếp hoặc qua cầu nối)
 */
function buildMpd(play, urlFor) {
  const dur = Math.max(1, Math.round(Number(play.duration) || 0))
  const rep = (r) => {
    const attrs = [
      `id="${esc(r.id)}"`,
      `bandwidth="${Math.max(1, Math.round(r.bandwidth || 1))}"`,
      r.codecs ? `codecs="${esc(r.codecs)}"` : '',
      r.width ? `width="${r.width}"` : '',
      r.height ? `height="${r.height}"` : '',
      r.fps ? `frameRate="${esc(r.fps)}"` : '',
      r.kind === 'audio' ? 'audioSamplingRate="44100"' : '',
    ]
      .filter(Boolean)
      .join(' ')
    return (
      `      <Representation ${attrs}>\n` +
      `        <BaseURL>${esc(urlFor(r))}</BaseURL>\n` +
      `        <SegmentBase indexRange="${esc(r.index)}"><Initialization range="${esc(r.init)}"/></SegmentBase>\n` +
      `      </Representation>\n`
    )
  }
  const set = (kind, list) =>
    list.length
      ? `    <AdaptationSet contentType="${kind}" mimeType="${kind}/mp4" segmentAlignment="true" subsegmentAlignment="true" subsegmentStartsWithSAP="1"${
          kind === 'audio' ? ' lang="und"' : ''
        }>\n${list.map(rep).join('')}    </AdaptationSet>\n`
      : ''
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" minBufferTime="PT1.5S" mediaPresentationDuration="PT${dur}S">\n` +
    `  <Period id="0" start="PT0S" duration="PT${dur}S">\n` +
    set('video', play.video) +
    set('audio', play.audio) +
    '  </Period>\n</MPD>\n'
  )
}

// ---------------------------------------------------------------------------
// Chuyển tiếp luồng
// ---------------------------------------------------------------------------
const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']

// Giữ kết nối tới CDN: một video tải thành rất nhiều đoạn nhỏ, mở kết nối mới mỗi đoạn rất chậm
const AGENTS = {
  'https:': new https.Agent({ keepAlive: true, maxSockets: 24 }),
  'http:': new http.Agent({ keepAlive: true, maxSockets: 24 }),
}
let warnedNoRange = false

/**
 * Chuyển tiếp 1 file video/ảnh của CDN Bilibili về trình duyệt, giữ nguyên Range.
 * Tốn băng thông VPS — chỉ dùng khi phát trực tiếp từ CDN không được.
 */
function pipeStream(req, res, target, referer, setCors, hops = 0, rangeArg) {
  let u
  try {
    u = new URL(target)
  } catch {
    res.writeHead(400)
    res.end('bad url')
    return
  }
  if (!/^https?:$/.test(u.protocol) || !hostAllowed(u.hostname, CDN_HOSTS)) {
    setCors(res)
    res.writeHead(403)
    res.end('host not allowed')
    return
  }
  const lib = u.protocol === 'http:' ? http : https
  const headers = { 'User-Agent': UA, Referer: referer, Accept: '*/*', 'Accept-Encoding': 'identity' }
  // Đoạn cần tải: ưu tiên ?r=0-1023 trong đường dẫn (web gửi kiểu này để nginx/aaPanel không nuốt mất
  // header Range khi bật cache), không có thì lấy header Range như thường.
  let range = rangeArg
  if (range === undefined) {
    const r = new URL(req.url, 'http://x').searchParams.get('r') || ''
    range = /^\d+-\d*$/.test(r) ? `bytes=${r}` : req.headers.range || ''
  }
  if (range) headers.Range = range
  else if (!warnedNoRange && /\.m4s/i.test(u.pathname)) {
    warnedNoRange = true
    console.warn('[bilibili-bridge] yêu cầu video không có Range — nếu đặt sau nginx, hãy TẮT cache của reverse proxy')
  }
  if (req.headers['if-range']) headers['If-Range'] = req.headers['if-range']

  const up = lib.request(u, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers, timeout: 20000, agent: AGENTS[u.protocol] }, (ur) => {
    const status = ur.statusCode || 502
    if (status >= 300 && status < 400 && ur.headers.location && hops < 3) {
      ur.resume()
      pipeStream(req, res, new URL(ur.headers.location, u).toString(), referer, setCors, hops + 1, range)
      return
    }
    setCors(res)
    // X-Accel-Buffering: no → nginx chuyển thẳng, không đệm cả file (kể cả khi chưa cấu hình proxy_buffering off)
    const out = { 'Cache-Control': 'private, max-age=3600', 'X-Accel-Buffering': 'no' }
    for (const h of PASS_HEADERS) if (ur.headers[h]) out[h] = ur.headers[h]
    res.writeHead(status, out)
    ur.pipe(res)
  })
  up.on('timeout', () => up.destroy(new Error('timeout')))
  up.on('error', () => {
    if (!res.headersSent) {
      setCors(res)
      res.writeHead(502)
    }
    res.end()
  })
  res.on('close', () => up.destroy())
  up.end()
}

module.exports = { AGENTS, CDN_HOSTS, b64, unb64, probe, fillRanges, buildMpd, pipeStream, parseBoxes }
