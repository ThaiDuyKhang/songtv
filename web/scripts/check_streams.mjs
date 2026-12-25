// Kiểm tra từng nguồn phát trong danh mục kênh (chạy mỗi ngày trên GitHub Actions).
// Kết quả ghi vào public/catalog/alive.json: { "checked": "...", "ok": [url…], "dead": [url…] }.
// build_m3u.mjs dùng kết quả để xếp nguồn còn sống lên đầu danh sách .m3u (app IPTV không tự thử
// nguồn khác như web AnTV). Máy kiểm tra ở nước ngoài nên nguồn chỉ xem được ở Việt Nam có thể bị
// tính là chết: các nguồn đó không bị bỏ, chỉ xếp sau.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cat = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'catalog')
const index = JSON.parse(readFileSync(join(cat, 'index.json'), 'utf8'))
const TIMEOUT = 10000
const CONCURRENCY = 48
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const streams = new Map()
for (const c of index.countries) {
  let rows = []
  try { rows = JSON.parse(readFileSync(join(cat, 'c', `${c.code}.json`), 'utf8')) } catch { continue }
  for (const ch of rows) for (const s of ch.s || []) if (s.u && !streams.has(s.u)) streams.set(s.u, s)
}

async function alive(s) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), TIMEOUT)
  try {
    const headers = { 'user-agent': s.a || UA }
    if (s.r) headers.referer = s.r
    const res = await fetch(s.u, { headers, signal: ctl.signal, redirect: 'follow' })
    if (!res.ok) return false
    const type = (res.headers.get('content-type') || '').toLowerCase()
    if (/video\/|mp2t|octet-stream/.test(type) && !/mpegurl/.test(type)) return true
    const text = (await res.text()).slice(0, 4096)
    return text.includes('#EXTM3U') || text.includes('#EXTINF')
  } catch {
    return false
  } finally {
    clearTimeout(t)
  }
}

const list = [...streams.values()]
const ok = []
const dead = []
let i = 0
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < list.length) {
    const s = list[i++]
    ;(await alive(s) ? ok : dead).push(s.u)
  }
}))
ok.sort(); dead.sort()
writeFileSync(join(cat, 'alive.json'), JSON.stringify({ checked: new Date().toISOString().slice(0, 10), ok, dead }) + '\n')
console.log(`Đã kiểm tra ${list.length} nguồn: sống ${ok.length}, chết ${dead.length}`)
