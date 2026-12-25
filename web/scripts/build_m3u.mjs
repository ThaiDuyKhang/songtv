// Tạo danh sách phát .m3u cho app IPTV (APTV, VLC, IPTV Smarters…) từ danh mục kênh của AnTV.
// Chạy tự động trước mỗi lần build (npm run build); file nằm trong public/ nên được phục vụ tĩnh,
// không tốn lượt Worker:
//   /iptv.m3u          → tất cả kênh (Việt Nam trước), mỗi quốc gia một nhóm
//   /m3u/vn.m3u …      → riêng từng quốc gia (mã 2 chữ, viết thường)
// Bỏ kênh 18+. Mỗi kênh một mục, dùng nguồn còn sống theo lần kiểm tra gần nhất (catalog/alive.json,
// do check_streams.mjs tạo mỗi ngày); các nguồn còn lại vào nhóm "… · nguồn dự phòng" để thử khi nguồn
// chính hết giờ. Kênh không còn nguồn nào sống bị xếp cuối nhóm.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const cat = join(root, 'catalog')
const index = JSON.parse(readFileSync(join(cat, 'index.json'), 'utf8'))
let ok = new Set()
let dead = new Set()
try {
  const a = JSON.parse(readFileSync(join(cat, 'alive.json'), 'utf8'))
  ok = new Set(a.ok || [])
  dead = new Set(a.dead || [])
} catch {
  /* chưa có kết quả kiểm tra: giữ thứ tự danh mục */
}
// Sống trước, chưa kiểm tra ở giữa, chết sau; cùng hạng thì giữ thứ tự danh mục.
const rank = (u) => (ok.has(u) ? 0 : dead.has(u) ? 2 : 1)

const VI = {
  VN: 'Việt Nam', US: 'Mỹ', IN: 'Ấn Độ', CN: 'Trung Quốc', ID: 'Indonesia', PK: 'Pakistan', KR: 'Hàn Quốc',
  TH: 'Thái Lan', MN: 'Mông Cổ', TW: 'Đài Loan', JP: 'Nhật Bản', HK: 'Hồng Kông', MY: 'Malaysia', PH: 'Philippines',
  SG: 'Singapore', KH: 'Campuchia', LA: 'Lào', MM: 'Myanmar', BD: 'Bangladesh', LK: 'Sri Lanka', NP: 'Nepal', MO: 'Ma Cao',
}

const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim()
const attr = (s) => clean(s).replace(/"/g, "'")

function lines(ch, s, group, name = ch.n) {
  const out = [`#EXTINF:-1 tvg-id="${attr(ch.id)}" tvg-name="${attr(name)}" tvg-logo="${attr(ch.l)}" group-title="${attr(group)}",${clean(name)}`]
  if (s.r) out.push(`#EXTVLCOPT:http-referrer=${clean(s.r)}`)
  if (s.a) out.push(`#EXTVLCOPT:http-user-agent=${clean(s.a)}`)
  out.push(clean(s.u))
  return out
}

const outDir = join(root, 'm3u')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

// Lịch phát sóng (XMLTV) cho app IPTV có hỗ trợ EPG; khớp kênh theo tvg-id / tên.
const head = '#EXTM3U x-tvg-url="https://epg.io.vn/epg.xml.gz" url-tvg="https://epg.io.vn/epg.xml.gz" playlist-name="AnTV"'
const all = [head]
const allBackup = []
let total = 0
const countries = [...index.countries].sort((a, b) => (a.code === 'VN' ? -1 : b.code === 'VN' ? 1 : 0))
for (const c of countries) {
  let rows
  try {
    rows = JSON.parse(readFileSync(join(cat, 'c', `${c.code}.json`), 'utf8'))
  } catch {
    continue
  }
  const group = `${c.flag || ''} ${VI[c.code] || c.name}`.trim()
  const main = []
  const tail = []
  const backup = []
  for (const ch of rows) {
    if (!ch || ch.x || !ch.s) continue
    const srcs = ch.s.filter((s) => s && s.u).map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.u) - rank(b.s.u) || a.i - b.i).map((x) => x.s)
    if (!srcs.length) continue
    ;(rank(srcs[0].u) === 2 ? tail : main).push(...lines(ch, srcs[0], group))
    srcs.slice(1).forEach((s, k) => backup.push(...lines(ch, s, `${group} · nguồn dự phòng`, `${ch.n} (nguồn ${k + 2})`)))
    total++
  }
  const mine = [head, ...main, ...tail, ...backup]
  all.push(...main, ...tail)
  allBackup.push(...backup)
  writeFileSync(join(outDir, `${c.code.toLowerCase()}.m3u`), mine.join('\n') + '\n')
}
writeFileSync(join(root, 'iptv.m3u'), [...all, ...allBackup].join('\n') + '\n')
console.log(`m3u: ${total} kênh → public/iptv.m3u, public/m3u/*.m3u`)
