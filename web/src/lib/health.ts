/**
 * Bộ nhớ "sức khoẻ" nguồn phát.
 *
 * Vì sao cần: danh sách kênh công khai có rất nhiều nguồn đã chết (nhà đài đổi CDN,
 * chặn theo vùng, hết hạn token…). Trước đây mỗi lần mở kênh đều thử lần lượt từng
 * nguồn với timeout 12s → gặp 2-3 nguồn chết là ngồi chờ gần phút, tưởng app treo.
 *
 * Cách làm: ghi nhớ nguồn nào vừa phát được / vừa chết vào localStorage, rồi
 *  - nguồn vừa phát được → đẩy lên đầu (lần sau vào là chạy ngay)
 *  - nguồn vừa chết     → đẩy xuống cuối (7 ngày sau mới thử lại, phòng khi nó sống lại)
 *
 * Không có gì rời khỏi máy người dùng, không gọi mạng.
 */

type Entry = { ok: number; fail: number; t: number }

const KEY = 'songtv.health.v1'
const OK_TTL = 30 * 24 * 3600_000 // nguồn tốt: ưu tiên trong 30 ngày
const FAIL_TTL = 7 * 24 * 3600_000 // nguồn chết: 7 ngày mới thử lại

let cache: Record<string, Entry> | null = null
let writeTimer: number | null = null

function load(): Record<string, Entry> {
  if (cache) return cache
  try {
    const raw = localStorage.getItem(KEY)
    cache = raw ? (JSON.parse(raw) as Record<string, Entry>) : {}
  } catch {
    cache = {}
  }
  return cache!
}

function flush() {
  if (writeTimer !== null) return
  writeTimer = window.setTimeout(() => {
    writeTimer = null
    try {
      localStorage.setItem(KEY, JSON.stringify(cache || {}))
    } catch {
      /* hết dung lượng thì thôi, không ảnh hưởng phát */
    }
  }, 800)
}

/** Điểm xếp hạng: càng cao càng nên thử trước. */
export function healthScore(url: string): number {
  const e = load()[url]
  if (!e) return 0
  const age = Date.now() - e.t
  if (e.ok && age < OK_TTL) return 40
  if (e.fail && age < FAIL_TTL) return -40
  return 0
}

/** Ghi nhận nguồn vừa phát được. */
export function markOk(url: string) {
  const db = load()
  db[url] = { ok: 1, fail: 0, t: Date.now() }
  prune(db)
  flush()
}

/** Ghi nhận nguồn vừa chết/không phát được. */
export function markFail(url: string) {
  const db = load()
  const prev = db[url]
  db[url] = { ok: 0, fail: (prev?.fail || 0) + 1, t: Date.now() }
  prune(db)
  flush()
}

/** Xoá ký ức về nguồn (dùng cho nút "Thử lại từ đầu"). */
export function clearHealth(urls: string[]) {
  const db = load()
  urls.forEach((u) => delete db[u])
  flush()
}

function prune(db: Record<string, Entry>) {
  const keys = Object.keys(db)
  if (keys.length < 900) return
  // giữ lại 600 nguồn được đụng tới gần nhất
  keys
    .sort((a, b) => (db[b]?.t || 0) - (db[a]?.t || 0))
    .slice(600)
    .forEach((k) => delete db[k])
}
