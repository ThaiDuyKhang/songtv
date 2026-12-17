'use strict'
/**
 * bilibili.tv (Bstation — bản quốc tế, có tiếng Việt).
 *
 * API: https://api.bilibili.tv/intl/gateway/web/...
 *   tìm kiếm      /web/v2/search_v2
 *   trang chủ     /web/v2/home/recommend
 *   video UGC     /web/v2/ugc/play/info
 *   phim/anime    /web/v2/ogv/play/season_info + /web/v2/ogv/play/episodes
 *   luồng phát    /web/playurl  (DASH: hình và tiếng tách riêng)
 *   tài khoản     /web/v2/user, /web/v2/user/following/list, /web/v2/user/archives
 * Đăng nhập QR: https://passport.bilibili.tv/x/intl/passport-login/qrcode/auth/{url,fetch}
 */
const { getJSON, UpstreamError, cookieToObj, objToCookie } = require('./http')
const session = require('./session')
const { stripHtml, img, duration, count, str, pick, preferAvc } = require('./common')

const SITE = 'tv'
const API = 'https://api.bilibili.tv/intl/gateway'
const PASSPORT = 'https://passport.bilibili.tv/x/intl/passport-login'
const REFERER = 'https://www.bilibili.tv/'
const HEADERS = { Referer: REFERER, Origin: 'https://www.bilibili.tv' }
const LOGIN_CODES = new Set([-101, -403, 10004004, 10004005, 10023006])

function locale(q) {
  return /^[a-z]{2}_[A-Z]{2}$/.test(q.lang || '') ? q.lang : 'vi_VN'
}

async function api(path, params, ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'web', ...params })
  const sess = session.get(ctx.sid, SITE)
  const { json } = await getJSON(`${API}${path}?${qs}`, { headers: HEADERS, cookie: sess?.cookie })
  if (json.code === 0) return json.data || {}
  if (LOGIN_CODES.has(json.code)) throw new UpstreamError('Cần đăng nhập bilibili.tv', 401, -101)
  if (json.code === 10004001) throw new UpstreamError('Nội dung bị chặn theo khu vực', 451, json.code)
  throw new UpstreamError(json.message || `bilibili.tv code ${json.code}`, 502, json.code)
}

// ---------------------------------------------------------------------------
// Chuẩn hoá dữ liệu
// ---------------------------------------------------------------------------
function author(it) {
  const a = it.author && typeof it.author === 'object' ? it.author : it.uploader || it.up || it.owner || {}
  return {
    name: stripHtml(pick(typeof it.author === 'string' ? it.author : undefined, a.name, a.nickname, a.uname, it.nickname, it.uname) || ''),
    id: str(pick(a.mid, it.mid, it.author_mid)),
    face: img(pick(a.face, a.avatar, it.face)),
  }
}

function card(it) {
  if (!it || typeof it !== 'object') return null
  const aid = str(pick(it.aid, it.oid, it.avid))
  const season = str(pick(it.season_id, it.seasonId))
  const ep = str(pick(it.episode_id, it.ep_id))
  if (!aid && !season) return null
  const a = author(it)
  return {
    site: SITE,
    kind: aid ? 'ugc' : 'ogv',
    id: aid || season,
    ep: aid ? '' : ep,
    title: stripHtml(pick(it.title, it.title_display, it.name) || ''),
    cover: img(pick(it.cover, it.horizontal_cover, it.vertical_cover, it.pic)),
    author: a.name,
    authorId: a.id,
    duration: duration(pick(it.duration, it.length)),
    views: count(pick(it.view, it.views, it.play, it.view_count)),
    badge: stripHtml([it.index_show, it.badge].find((x) => typeof x === 'string' && x) || ''),
  }
}

function channel(it) {
  if (!it || typeof it !== 'object') return null
  const id = str(pick(it.mid, it.uid))
  if (!id) return null
  return {
    site: SITE,
    id,
    name: stripHtml(pick(it.nickname, it.name, it.uname, it.title) || `UID ${id}`),
    face: img(pick(it.face, it.avatar, it.cover)),
    sign: stripHtml(pick(it.sign, it.desc, it.introduction) || ''),
    fans: count(pick(it.fans, it.follower, it.fans_count)),
  }
}

const cards = (list) => (Array.isArray(list) ? list.map(card).filter(Boolean) : [])

// ---------------------------------------------------------------------------
// Duyệt / tìm kiếm
// ---------------------------------------------------------------------------
async function home(ctx) {
  const pn = Number(ctx.query.pn) || 1
  const data = await api('/web/v2/home/recommend', { pn, ps: 30 }, ctx)
  const items = cards(data.cards || data.items || data.list)
  return { items, hasMore: items.length > 0 }
}

async function search(ctx) {
  const q = String(ctx.query.q || '').trim()
  if (!q) return { items: [], channels: [], hasMore: false }
  const pn = Number(ctx.query.pn) || 1
  const ps = 20
  const data = await api('/web/v2/search_v2', { keyword: q, pn, ps, highlight: 0, qid: '', sort: 0, duration_type: 0 }, ctx)
  const items = []
  const channels = []
  const seen = new Set()
  for (const mod of data.modules || []) {
    for (const it of mod.items || mod.data || []) {
      const c = card(it)
      if (c) {
        const k = `${c.kind}:${c.id}`
        if (!seen.has(k)) {
          seen.add(k)
          items.push(c)
        }
        continue
      }
      const ch = channel(it)
      if (ch && !seen.has(`ch:${ch.id}`)) {
        seen.add(`ch:${ch.id}`)
        channels.push(ch)
      }
    }
  }
  const more = data.has_next ?? data.has_more
  return { items, channels, hasMore: more == null ? items.length >= ps / 2 : !!more }
}

// ---------------------------------------------------------------------------
// Chi tiết video / phim
// ---------------------------------------------------------------------------
async function video(ctx) {
  const { aid, season, ep } = ctx.query
  if (aid) {
    if (!/^\d+$/.test(aid)) throw new UpstreamError('aid không hợp lệ', 400)
    let arc = {}
    try {
      const d = await api('/web/v2/ugc/play/info', { aid }, ctx)
      arc = d.archive || d.video || d || {}
    } catch (e) {
      if (e.status === 401 || e.status === 451) throw e
      arc = {} // vẫn cho phát dù không lấy được tiêu đề
    }
    const a = author(arc)
    const title = stripHtml(pick(arc.title, arc.title_display) || `Video ${aid}`)
    return {
      site: SITE,
      kind: 'ugc',
      id: aid,
      title,
      desc: stripHtml(arc.desc || ''),
      cover: img(arc.cover),
      author: { id: a.id, name: a.name, face: a.face },
      date: str(arc.formatted_pub_date || arc.pub_date || ''),
      parts: [{ id: aid, title }],
      current: aid,
      url: `https://www.bilibili.tv/vi/video/${aid}`,
    }
  }

  if (!/^\d+$/.test(season || '') && !/^\d+$/.test(ep || '')) throw new UpstreamError('Thiếu aid hoặc season/ep', 400)
  let info = {}
  let parts = []
  if (season) {
    const [si, eps] = await Promise.all([
      api('/web/v2/ogv/play/season_info', { season_id: season }, ctx).catch(() => ({})),
      api('/web/v2/ogv/play/episodes', { season_id: season }, ctx).catch(() => ({})),
    ])
    info = si.season || si || {}
    let n = 0
    for (const sec of eps.sections || []) {
      for (const e of sec.episodes || []) {
        n += 1
        parts.push({
          id: str(e.episode_id || e.ep_id),
          title: stripHtml(pick(e.title_display, e.short_title_display, e.title) || `Tập ${n}`),
          cover: img(e.cover),
        })
      }
    }
  }
  if (!parts.length && ep) parts = [{ id: String(ep), title: `Tập ${ep}` }]
  const current = ep && parts.some((p) => p.id === String(ep)) ? String(ep) : parts[0]?.id || ''
  return {
    site: SITE,
    kind: 'ogv',
    id: String(season || ''),
    title: stripHtml(pick(info.title, info.season_title) || 'Bilibili'),
    desc: stripHtml(pick(info.description, info.evaluate) || ''),
    cover: img(pick(info.horizontal_cover, info.cover, info.vertical_cover)),
    author: { id: '', name: 'Bilibili', face: '' },
    parts,
    current,
    url: season ? `https://www.bilibili.tv/vi/play/${season}${current ? `/${current}` : ''}` : '',
  }
}

/** Luồng phát đã chuẩn hoá: { duration, video[], audio[], locked[] } */
async function play(ctx) {
  const { aid, ep } = ctx.query
  const params = { qn: 112, type: 0, device: 'wap', tf: 0, fnval: 16, fnver: 0 }
  if (/^\d+$/.test(ep || '')) params.ep_id = ep
  else if (/^\d+$/.test(aid || '')) params.aid = aid
  else throw new UpstreamError('Thiếu aid hoặc ep', 400)

  const data = await api('/web/playurl', params, ctx)
  const pu = data.playurl || data
  const video = []
  const locked = []
  for (const v of pu.video || []) {
    const r = v.video_resource || {}
    const info = v.stream_info || {}
    const qn = Number(pick(info.quality, r.quality)) || 0
    const label = stripHtml(info.desc_words || (r.height ? `${r.height}P` : `Q${qn}`))
    if (!r.url && !(r.backup_url || []).length) {
      locked.push(label + (info.need_vip ? ' · VIP' : info.need_login ? ' · cần đăng nhập' : ''))
      continue
    }
    const sb = r.segment_base || {}
    video.push({
      id: `q${qn}`,
      kind: 'video',
      qn,
      label,
      url: r.url || r.backup_url[0],
      backups: (r.backup_url || []).filter((u) => u && u !== r.url),
      bandwidth: Number(r.bandwidth) || 0,
      codecs: r.codecs || '',
      width: Number(r.width) || 0,
      height: Number(r.height) || 0,
      fps: r.frame_rate || '',
      init: sb.initialization || (sb.range ? sb.range : ''),
      index: sb.index_range || '',
    })
  }
  const audio = []
  for (const a of pu.audio_resource || []) {
    if (!a.url && !(a.backup_url || []).length) continue
    const sb = a.segment_base || {}
    audio.push({
      id: `a${a.quality || audio.length}`,
      kind: 'audio',
      qn: Number(a.quality) || 0,
      label: `${Math.round((Number(a.bandwidth) || 0) / 1000)}k`,
      url: a.url || a.backup_url[0],
      backups: (a.backup_url || []).filter((u) => u && u !== a.url),
      bandwidth: Number(a.bandwidth) || 0,
      codecs: a.codecs || 'mp4a.40.2',
      init: sb.initialization || (sb.range ? sb.range : ''),
      index: sb.index_range || '',
    })
  }
  audio.sort((x, y) => y.bandwidth - x.bandwidth)
  if (!video.length) {
    if (locked.length) throw new UpstreamError(`Video cần đăng nhập/VIP (${locked.join(', ')})`, 401, -101)
    throw new UpstreamError('bilibili.tv không trả về luồng phát (có thể bị chặn khu vực)', 404)
  }
  return {
    duration: (Number(pu.duration) || 0) / 1000,
    video: preferAvc(video),
    audio,
    mp4: [],
    locked,
  }
}

// ---------------------------------------------------------------------------
// Tài khoản
// ---------------------------------------------------------------------------
async function fetchUser(cookie, ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'web' })
  const { json } = await getJSON(`${API}/web/v2/user?${qs}`, { headers: HEADERS, cookie })
  const d = json.data || {}
  const logged = json.code === 0 && (d.is_login === true || (d.mid && d.mid !== '0'))
  if (!logged) return null
  return {
    id: str(d.mid),
    name: stripHtml(pick(d.nickname, d.uname, d.name, d.user_name) || `UID ${d.mid}`),
    face: img(pick(d.face, d.avatar)),
  }
}

async function me(ctx) {
  const sess = session.get(ctx.sid, SITE)
  if (!sess) return { login: false }
  if (ctx.query.check !== '1' && sess.user) return { login: true, user: sess.user }
  const user = await fetchUser(sess.cookie, ctx)
  if (!user) {
    session.clear(ctx.sid, SITE)
    return { login: false, expired: true }
  }
  session.set(ctx.sid, SITE, { ...sess, user })
  return { login: true, user }
}

async function saveLogin(ctx, cookieObj) {
  const cookie = objToCookie(cookieObj)
  const user = await fetchUser(cookie, ctx)
  if (!user) throw new UpstreamError('Cookie không đăng nhập được bilibili.tv (hết hạn hoặc sai)', 401, -101)
  session.set(ctx.sid, SITE, { cookie, user })
  return user
}

async function loginQr(ctx) {
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'tv' })
  const { json } = await getJSON(`${PASSPORT}/qrcode/auth/url?${qs}`, { headers: HEADERS })
  const url = json.data?.qr_url
  const key = url ? new URL(url).searchParams.get('ticket') : ''
  if (json.code !== 0 || !url || !key) throw new UpstreamError(json.message || 'Không lấy được mã QR bilibili.tv')
  return { url, key, hint: 'Mở app Bilibili (Bstation) trên điện thoại → quét mã' }
}

async function loginPoll(ctx) {
  const key = String(ctx.query.key || '')
  if (!key) throw new UpstreamError('Thiếu key', 400)
  const qs = new URLSearchParams({ s_locale: locale(ctx.query), platform: 'tv', ticket: key })
  const { json, cookies } = await getJSON(`${PASSPORT}/qrcode/auth/fetch?${qs}`, { headers: HEADERS })
  if (json.code === 10018101) return { status: 'waiting' }
  if (json.code === 10018102 && !json.data) return { status: 'scanned' }
  if (json.code === 10018100) return { status: 'expired' }
  if (json.code !== 0) throw new UpstreamError(json.message || `QR code ${json.code}`)
  const jar = { ...cookies }
  for (const c of json.data?.cookie_info?.cookies || []) if (c?.name && c?.value) jar[c.name] = c.value
  if (!jar.SESSDATA) {
    return { status: 'error', message: 'Đã quét nhưng bilibili.tv không trả cookie — dùng cách "Dán cookie".' }
  }
  const user = await saveLogin(ctx, jar)
  return { status: 'ok', user }
}

async function loginCookie(ctx) {
  const raw = String(ctx.body?.cookie || '').trim()
  if (!raw) throw new UpstreamError('Chưa dán cookie', 400)
  const obj = raw.includes('=') ? cookieToObj(raw) : { SESSDATA: raw }
  if (!obj.SESSDATA) throw new UpstreamError('Cookie phải có SESSDATA', 400)
  const user = await saveLogin(ctx, obj)
  return { login: true, user }
}

async function logout(ctx) {
  session.clear(ctx.sid, SITE)
  return { login: false }
}

async function myMid(ctx) {
  const r = await me(ctx)
  if (!r.login) throw new UpstreamError('Cần đăng nhập bilibili.tv', 401, -101)
  return r.user.id
}

async function following(ctx) {
  const mid = await myMid(ctx)
  const data = await api('/web/v2/user/following/list', { mid, ps: 20, cursor: String(ctx.query.cursor || '0') }, ctx)
  const items = (data.followings || data.list || []).map(channel).filter(Boolean)
  const next = data.cursor == null ? '' : String(data.cursor)
  return { items, cursor: next, hasMore: !!data.has_more && !!next }
}

async function channelVideos(ctx) {
  const mid = String(ctx.query.mid || '')
  if (!/^\d+$/.test(mid)) throw new UpstreamError('mid không hợp lệ', 400)
  const pn = Number(ctx.query.pn) || 1
  const data = await api('/web/v2/user/archives', { mid, pn, ps: 20 }, ctx)
  const list = data.cards || data.archives || data.list || []
  const items = cards(list)
  let info = null
  if (pn === 1) {
    const first = list.find((c) => c && c.author)
    if (first) info = channel({ ...first.author, mid })
  }
  return { info, items, hasMore: data.has_next == null ? items.length >= 20 : !!data.has_next }
}

module.exports = {
  SITE,
  REFERER,
  handlers: {
    home,
    search,
    video,
    play,
    me,
    'login/qr': loginQr,
    'login/poll': loginPoll,
    'login/cookie': loginCookie,
    logout,
    following,
    channel: channelVideos,
  },
}
