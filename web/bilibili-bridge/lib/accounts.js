'use strict'
/**
 * Tài khoản SóngTV (không phụ thuộc tài khoản Bilibili): lưu yêu thích, đã xem, vị trí xem dở,
 * kênh Bilibili theo dõi, thứ tự giao diện… để đổi thiết bị vẫn xem tiếp.
 *
 * Lưu trong DATA_DIR/accounts/ (thư mục data/ không lên git):
 *   users.json   — tên đăng nhập → { id, salt, hash } (mật khẩu băm scrypt, không lưu bản gốc)
 *   tokens.json  — mã đăng nhập → { id, at }
 *   <id>.json    — dữ liệu đồng bộ: { key: { v, t } }  (t = thời điểm sửa, ms)
 *
 * POST /acc/register {username, password}   POST /acc/login {username, password}
 * POST /acc/logout   GET /acc/me   GET /acc/state   POST /acc/state {items: {key: {v, t}}}
 * Gửi mã đăng nhập bằng header  Authorization: Bearer <token>
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const DIR = path.join(DATA_DIR, 'accounts')
const USERS = path.join(DIR, 'users.json')
const TOKENS = path.join(DIR, 'tokens.json')
const MAX_STATE = 3 * 1024 * 1024
// Khoá gộp từng mục bên trong (vị trí xem dở: mỗi video một mục), còn lại thay cả khoá
const MAP_KEYS = new Set(['resume'])

class AccError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, data) {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

let users = readJson(USERS, {})
let tokens = readJson(TOKENS, {})

// Luôn đọc lại file trước khi sửa rồi mới ghi: lúc cập nhật có thể bản cũ và bản mới của cầu nối chạy cùng lúc vài giây,
// mỗi bản giữ một bản sao trong bộ nhớ → không đọc lại thì bản này ghi đè làm mất phiên đăng nhập của bản kia.
const reloadTokens = () => (tokens = readJson(TOKENS, tokens))
const reloadUsers = () => (users = readJson(USERS, users))

const norm = (u) => String(u || '').trim().toLowerCase()
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex')

// Chống dò mật khẩu: tối đa 10 lần sai / 10 phút cho mỗi IP
const fails = new Map()
function checkRate(ip) {
  const f = fails.get(ip)
  if (f && f.n >= 10 && Date.now() - f.at < 10 * 60 * 1000) throw new AccError('Sai quá nhiều lần, thử lại sau 10 phút', 429)
}
function noteFail(ip) {
  const f = fails.get(ip)
  if (!f || Date.now() - f.at > 10 * 60 * 1000) fails.set(ip, { n: 1, at: Date.now() })
  else f.n += 1
  if (fails.size > 5000) fails.clear()
}

function newToken(id) {
  reloadTokens()
  const t = crypto.randomBytes(32).toString('hex')
  tokens[t] = { id, at: Date.now() }
  // mỗi tài khoản giữ tối đa 20 thiết bị đăng nhập
  const mine = Object.entries(tokens).filter(([, v]) => v.id === id).sort((a, b) => b[1].at - a[1].at)
  for (const [k] of mine.slice(20)) delete tokens[k]
  writeJson(TOKENS, tokens)
  return t
}

function auth(req) {
  const m = /^Bearer\s+([a-f0-9]{64})$/i.exec(req.headers.authorization || '')
  let rec = m && tokens[m[1]]
  // không có trong bộ nhớ → có thể bản cầu nối khác vừa ghi: đọc lại file rồi mới kết luận hết phiên
  if (m && !rec) rec = reloadTokens()[m[1]]
  if (!rec) throw new AccError('Chưa đăng nhập tài khoản hoặc phiên đã hết', 401)
  let user = Object.entries(users).find(([, u]) => u.id === rec.id)
  if (!user) user = Object.entries(reloadUsers()).find(([, u]) => u.id === rec.id)
  if (!user) throw new AccError('Tài khoản không còn tồn tại', 401)
  return { token: m[1], id: rec.id, username: user[0] }
}

function register(body, ip) {
  checkRate(ip)
  reloadUsers()
  const username = norm(body.username)
  const password = String(body.password || '')
  if (!/^[a-z0-9_.]{3,32}$/.test(username)) throw new AccError('Tên đăng nhập 3–32 ký tự: chữ không dấu, số, dấu _ hoặc .')
  if (password.length < 6) throw new AccError('Mật khẩu tối thiểu 6 ký tự')
  if (users[username]) throw new AccError('Tên đăng nhập đã có người dùng', 409)
  const salt = crypto.randomBytes(16).toString('hex')
  const id = crypto.randomBytes(8).toString('hex')
  users[username] = { id, salt, hash: hashPw(password, salt), created: Date.now() }
  writeJson(USERS, users)
  return { token: newToken(id), username }
}

function login(body, ip) {
  checkRate(ip)
  const username = norm(body.username)
  const u = users[username] || reloadUsers()[username]
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(body.password || '', u.salt), 'hex'), Buffer.from(u.hash, 'hex'))
  if (!ok) {
    noteFail(ip)
    throw new AccError('Sai tên đăng nhập hoặc mật khẩu', 401)
  }
  return { token: newToken(u.id), username }
}

function logout(req) {
  const a = auth(req)
  reloadTokens()
  delete tokens[a.token]
  writeJson(TOKENS, tokens)
  return { ok: true }
}

const stateFile = (id) => path.join(DIR, `${id}.json`)

/** Gộp: mục nào có thời điểm sửa mới hơn thì thắng; khoá "resume" gộp từng video. */
function mergeState(cur, items) {
  for (const [key, it] of Object.entries(items || {})) {
    if (!/^[a-zA-Z0-9_.:-]{1,60}$/.test(key) || !it || typeof it !== 'object') continue
    const t = Number(it.t) || 0
    if (MAP_KEYS.has(key) && it.v && typeof it.v === 'object') {
      const base = (cur[key] && cur[key].v) || {}
      for (const [k, e] of Object.entries(it.v)) {
        if (!e || typeof e !== 'object') continue
        if (!base[k] || (Number(e.t) || 0) >= (Number(base[k].t) || 0)) base[k] = e
      }
      // giữ 300 video gần nhất
      const keep = Object.entries(base).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, 300)
      cur[key] = { v: Object.fromEntries(keep), t: Math.max(t, (cur[key] && cur[key].t) || 0) }
    } else if (!cur[key] || t >= (Number(cur[key].t) || 0)) {
      cur[key] = { v: it.v, t }
    }
  }
  return cur
}

function getState(req) {
  const a = auth(req)
  return { username: a.username, items: readJson(stateFile(a.id), {}) }
}

function putState(req, body) {
  const a = auth(req)
  const cur = mergeState(readJson(stateFile(a.id), {}), body.items)
  const text = JSON.stringify(cur)
  if (text.length > MAX_STATE) throw new AccError('Dữ liệu đồng bộ quá lớn', 413)
  writeJson(stateFile(a.id), cur)
  return { username: a.username, items: cur }
}

function me(req) {
  const a = auth(req)
  return { username: a.username }
}

async function handle(action, req, body, ip) {
  switch (action) {
    case 'register':
      return register(body, ip)
    case 'login':
      return login(body, ip)
    case 'logout':
      return logout(req)
    case 'me':
      return me(req)
    case 'state':
      return req.method === 'POST' ? putState(req, body) : getState(req)
    default:
      throw new AccError(`không có việc acc/${action}`, 404)
  }
}

/**
 * Tài khoản quản trị (được sửa thương hiệu / SEO của web): biến SITE_ADMINS="ten1,ten2" hoặc file data/site_admins
 * (mỗi dòng một tên đăng nhập); không có thì là tài khoản tạo đầu tiên.
 */
function admins() {
  let raw = process.env.SITE_ADMINS || ''
  if (!raw) {
    try {
      raw = fs.readFileSync(path.join(DATA_DIR, 'site_admins'), 'utf8')
    } catch {
      /* chưa có file */
    }
  }
  const env = String(raw)
    .split(/[\s,]+/)
    .map(norm)
    .filter(Boolean)
  if (env.length) return env
  const first = Object.entries(users).sort((a, b) => (a[1].created || 0) - (b[1].created || 0))[0]
  return first ? [first[0]] : []
}

/** Trả về tên đăng nhập nếu là quản trị, ngược lại báo lỗi. */
function requireAdmin(req) {
  const a = auth(req)
  if (!admins().includes(a.username)) throw new AccError('Chỉ tài khoản quản trị mới sửa được', 403)
  return a.username
}

function isAdminReq(req) {
  try {
    return admins().includes(auth(req).username)
  } catch {
    return false
  }
}

module.exports = { handle, AccError, mergeState, requireAdmin, isAdminReq }
