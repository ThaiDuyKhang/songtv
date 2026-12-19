'use strict'
/**
 * Lưu phiên đăng nhập Bilibili theo từng trình duyệt.
 *
 * Trình duyệt tự tạo một mã ngẫu nhiên (sid, 32 ký tự hex) và gửi kèm mỗi request
 * qua header `X-Bili-Sid` (hoặc ?sid=). Cookie Bilibili chỉ nằm trên cầu nối,
 * không bao giờ trả về trình duyệt — người khác biết địa chỉ cầu nối cũng không
 * dùng được tài khoản của bạn nếu không có sid.
 *
 * Dữ liệu ghi vào DATA_DIR/sessions.json (mặc định ./data), quyền 600.
 */
const fs = require('node:fs')
const path = require('node:path')

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
const FILE = path.join(DATA_DIR, 'sessions.json')
const MAX_AGE_MS = 180 * 24 * 3600 * 1000

let store = {}
try {
  store = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}
} catch {
  store = {}
}

// Các thay đổi chưa ghi (để gộp với file trên ổ đĩa, không ghi đè phiên do bản cầu nối khác vừa lưu)
const changed = new Map() // `${sid}|${site}` -> giá trị mới, hoặc null = đã xoá
const readFile = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}
  } catch {
    return null
  }
}

let timer = null
function save() {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    try {
      // gộp: lấy file hiện có rồi áp các thay đổi của bản này lên
      const disk = readFile()
      if (disk) {
        for (const [k, v] of changed) {
          const [sid, site] = k.split('|')
          if (v) (disk[sid] = disk[sid] || {})[site] = v
          else if (disk[sid]) {
            delete disk[sid][site]
            if (!Object.keys(disk[sid]).length) delete disk[sid]
          }
        }
        store = disk
      }
      changed.clear()
      fs.mkdirSync(DATA_DIR, { recursive: true })
      const tmp = `${FILE}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(store), { mode: 0o600 })
      fs.renameSync(tmp, FILE)
    } catch (e) {
      console.error('[bilibili-bridge] không ghi được phiên:', e.message)
    }
  }, 300)
}

function validSid(sid) {
  return typeof sid === 'string' && /^[a-f0-9]{32}$/.test(sid)
}

/** Phiên của 1 trang (site = 'tv' | 'cn'): { cookie, user } hoặc null. */
function get(sid, site) {
  if (!validSid(sid)) return null
  let s = store[sid]
  // không có trong bộ nhớ → đọc lại file (bản cầu nối khác có thể vừa lưu phiên này)
  if (!s || !s[site]) {
    const disk = readFile()
    if (disk && disk[sid] && disk[sid][site]) {
      store[sid] = { ...(store[sid] || {}), ...disk[sid] }
      s = store[sid]
    }
  }
  if (!s || !s[site]) return null
  if (Date.now() - (s[site].at || 0) > MAX_AGE_MS) return null
  return s[site]
}

function set(sid, site, value) {
  if (!validSid(sid)) return
  store[sid] = store[sid] || {}
  store[sid][site] = { ...value, at: Date.now() }
  changed.set(`${sid}|${site}`, store[sid][site])
  save()
}

function clear(sid, site) {
  if (!validSid(sid) || !store[sid]) return
  delete store[sid][site]
  if (!Object.keys(store[sid]).length) delete store[sid]
  changed.set(`${sid}|${site}`, null)
  save()
}

module.exports = { get, set, clear, validSid }
