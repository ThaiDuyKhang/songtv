import type { Channel } from './types'

const hash = (s: string) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return Math.abs(h).toString(36)
}

const parseAttrs = (line: string) => {
  const out: Record<string, string> = {}
  const re = /([a-zA-Z0-9_-]+)="([^"]*)"/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) out[m[1].toLowerCase()] = m[2].trim()
  const re2 = /([a-zA-Z0-9_-]+)='([^']*)'/g
  while ((m = re2.exec(line))) out[m[1].toLowerCase()] = m[2].trim()
  return out
}

/** Đọc playlist M3U/M3U8 dạng text → danh sách kênh của riêng người dùng. */
export function parseM3U(text: string): Channel[] {
  const lines = text.replace(/\r/g, '').split('\n')
  const out: Channel[] = []
  const seen = new Set<string>()
  let pending: { name: string; logo: string; group: string; id: string } | null = null

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#EXTINF')) {
      const attrs = parseAttrs(line)
      const name = (line.split(',').slice(1).join(',') || attrs['tvg-name'] || 'Kênh').trim()
      pending = {
        name: name || 'Kênh',
        logo: attrs['tvg-logo'] || '',
        group: attrs['group-title'] || attrs['tvg-group'] || 'Khác',
        id: attrs['tvg-id'] || '',
      }
      continue
    }
    if (line.startsWith('#')) continue
    if (!/^https?:\/\//i.test(line)) continue
    const info = pending || { name: 'Kênh', logo: '', group: 'Khác', id: '' }
    const key = `${line}`
    if (seen.has(key)) {
      pending = null
      continue
    }
    seen.add(key)
    out.push({
      id: `x-${hash(info.id + line)}`,
      n: info.name,
      l: info.logo,
      g: [info.group],
      c: 'CUS',
      s: [{ u: line, q: '', r: '', a: '' }],
      w: '',
      x: 0,
      o: 0,
      custom: true,
    })
    pending = null
    if (out.length >= 20000) break
  }
  if (!out.length) throw new Error('Không thấy kênh nào trong playlist này')
  // gộp nhiều nguồn của cùng một kênh (trùng tên + nhóm)
  const merged = new Map<string, Channel>()
  for (const ch of out) {
    const k = `${ch.n.toLowerCase()}|${ch.g[0].toLowerCase()}`
    const hit = merged.get(k)
    if (hit) {
      if (!hit.s.some((s) => s.u === ch.s[0].u)) hit.s.push(ch.s[0])
    } else {
      merged.set(k, ch)
    }
  }
  return [...merged.values()].slice(0, 5000)
}

/** Xtream Codes → dựng link playlist M3U chuẩn. */
export function xtreamUrl(base: string, user: string, pass: string): string {
  const b = base.trim().replace(/\/+$/, '').replace(/\/get\.php.*$/i, '')
  return `${b}/get.php?username=${encodeURIComponent(user)}&password=${encodeURIComponent(pass)}&type=m3u_plus&output=ts`
}

export async function fetchPlaylist(url: string): Promise<Channel[]> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Nguồn trả về lỗi ${res.status}`)
  const text = await res.text()
  if (!/^#EXTM3U/i.test(text.trim())) throw new Error('Link này không phải playlist M3U')
  return parseM3U(text)
}
