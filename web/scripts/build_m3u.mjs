// Tạo danh sách phát .m3u cho app IPTV (APTV, VLC, IPTV Smarters…) từ danh mục kênh của AnTV.
// Chạy tự động trước mỗi lần build (npm run build); file nằm trong public/ nên được phục vụ tĩnh,
// không tốn lượt Worker:
//   /iptv.m3u          → tất cả kênh (Việt Nam trước), mỗi quốc gia một nhóm
//   /m3u/vn.m3u …      → riêng từng quốc gia (mã 2 chữ, viết thường)
// Bỏ kênh 18+; mỗi kênh lấy luồng đầu tiên trong danh mục (đã xếp luồng tốt lên trước).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const cat = join(root, 'catalog')
const index = JSON.parse(readFileSync(join(cat, 'index.json'), 'utf8'))

const VI = {
  VN: 'Việt Nam', US: 'Mỹ', IN: 'Ấn Độ', CN: 'Trung Quốc', ID: 'Indonesia', PK: 'Pakistan', KR: 'Hàn Quốc',
  TH: 'Thái Lan', MN: 'Mông Cổ', TW: 'Đài Loan', JP: 'Nhật Bản', HK: 'Hồng Kông', MY: 'Malaysia', PH: 'Philippines',
  SG: 'Singapore', KH: 'Campuchia', LA: 'Lào', MM: 'Myanmar', BD: 'Bangladesh', LK: 'Sri Lanka', NP: 'Nepal', MO: 'Ma Cao',
}

const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim()
const attr = (s) => clean(s).replace(/"/g, "'")

function lines(ch, group) {
  const s = ch.s[0]
  const out = [`#EXTINF:-1 tvg-id="${attr(ch.id)}" tvg-name="${attr(ch.n)}" tvg-logo="${attr(ch.l)}" group-title="${attr(group)}",${clean(ch.n)}`]
  if (s.r) out.push(`#EXTVLCOPT:http-referrer=${clean(s.r)}`)
  if (s.a) out.push(`#EXTVLCOPT:http-user-agent=${clean(s.a)}`)
  out.push(clean(s.u))
  return out
}

const outDir = join(root, 'm3u')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const head = '#EXTM3U playlist-name="AnTV"'
const all = [head]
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
  const mine = [head]
  for (const ch of rows) {
    if (!ch || ch.x || !ch.s || !ch.s.length || !ch.s[0].u) continue
    const l = lines(ch, group)
    mine.push(...l)
    all.push(...l)
    total++
  }
  writeFileSync(join(outDir, `${c.code.toLowerCase()}.m3u`), mine.join('\n') + '\n')
}
writeFileSync(join(root, 'iptv.m3u'), all.join('\n') + '\n')
console.log(`m3u: ${total} kênh → public/iptv.m3u, public/m3u/*.m3u`)
