/**
 * Lớp lấy luồng live Bilibili.
 *
 * Vì sao phải đi qua server: API của Bilibili không mở CORS cho tên miền khác,
 * nên gọi thẳng từ trình duyệt sẽ bị chặn. Trên site này mọi request đi qua
 * `/api/...` (máy chủ tự chuyển tiếp sang api.live.bilibili.com), nên không còn
 * chuyện bị chặn tên miền nữa. Muốn gắn vào web khác: dán địa chỉ cầu nối trong tab Bilibili (hoặc sửa `getBridgeBase`)
 * (xem thư mục bilibili-bridge trong bộ source).
 */
const LS_BRIDGE = 'songtv.biliBridge'
/** Đặt sẵn lúc build: VITE_BILI_BRIDGE=https://bili.tenmiencuaban.com npm run build (hoặc file .env). */
const ENV_BASE = String(import.meta.env.VITE_BILI_BRIDGE || '').trim().replace(/\/+$/, '')
const DEFAULT_BASE = ENV_BASE || `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api`

/** Địa chỉ cầu nối đang dùng: do người dùng dán vào và lưu trong máy, hoặc mặc định cùng tên miền. */
export function getBridgeBase(): string {
  try {
    const v = localStorage.getItem(LS_BRIDGE)
    if (v) return v.replace(/\/+$/, '')
  } catch {
    /* trình duyệt chặn localStorage thì dùng mặc định */
  }
  return DEFAULT_BASE
}

/** Đã có địa chỉ cầu nối (dán tay hoặc đặt sẵn lúc build). */
export function isBridgeConfigured(): boolean {
  return !!ENV_BASE || hasManualBridge()
}

export function hasManualBridge(): boolean {
  try {
    return !!localStorage.getItem(LS_BRIDGE)
  } catch {
    return false
  }
}

export function setBridgeBase(url: string): void {
  try {
    const t = url.trim().replace(/\/+$/, '')
    if (t) localStorage.setItem(LS_BRIDGE, t)
    else localStorage.removeItem(LS_BRIDGE)
  } catch {
    /* bỏ qua */
  }
}

/** Gọi thử một phát để biết cầu nối có sống không. */
export async function testBridge(base = getBridgeBase()): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(`${base}/room/v1/room/get_user_recommend?page=1&page_size=1`, {
      headers: { accept: 'application/json' },
    })
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` }
    const json = (await res.json().catch(() => null)) as { code?: number } | null
    if (!json || json.code !== 0) return { ok: false, detail: `code ${json?.code ?? '?'}` }
    return { ok: true, detail: 'OK' }
  } catch (e) {
    return { ok: false, detail: (e as Error).message }
  }
}

export type BiliRoom = {
  id: number
  title: string
  uname: string
  cover: string
  face: string
  area: string
  online: number
}

type RawRoom = {
  roomid: number
  title?: string
  uname?: string
  system_cover?: string
  cover?: string
  keyframe?: string
  face?: string
  areaName?: string
  online?: number
}

function toRoom(r: RawRoom): BiliRoom {
  return {
    id: r.roomid,
    title: (r.title || `Phòng ${r.roomid}`).trim(),
    uname: (r.uname || '').trim(),
    cover: r.system_cover || r.cover || r.keyframe || '',
    face: r.face || '',
    area: r.areaName || '',
    online: Number(r.online) || 0,
  }
}

/** Danh sách phòng đang live được Bilibili gợi ý (đổi theo từng lần gọi). */
export async function fetchRooms(page = 1, size = 30): Promise<BiliRoom[]> {
  const res = await fetch(`${getBridgeBase()}/room/v1/room/get_user_recommend?page=${page}&page_size=${size}`)
  const json = (await res.json()) as { code: number; data?: RawRoom[] }
  if (json.code !== 0 || !json.data) return []
  return json.data.filter((r) => r.roomid).map(toRoom)
}

/** Thông tin 1 phòng theo số phòng hoặc link live.bilibili.com/<id>. */
export async function fetchRoom(roomId: number): Promise<BiliRoom | null> {
  const res = await fetch(`${getBridgeBase()}/room/v1/room/get_info?room_id=${roomId}`)
  const json = (await res.json()) as { code: number; data?: RawRoom }
  if (json.code !== 0 || !json.data) return null
  return toRoom({ ...json.data, roomid: roomId })
}

export type PlayLine = { url: string; label: string }

type StreamCodec = { codec_name: string; base_url: string; url_info: { host: string; extra: string }[] }
type StreamFormat = { format_name: string; codec: StreamCodec[] }
type StreamProtocol = { protocol_name: string; format: StreamFormat[] }

/**
 * Lấy danh sách luồng phát của phòng.
 * Ưu tiên HLS (mượt, nhiều trình duyệt đọc được), sau đó mới tới FLV.
 */
export async function resolvePlay(roomId: number): Promise<PlayLine[]> {
  const qs = new URLSearchParams({
    room_id: String(roomId),
    protocol: '0,1',
    format: '0,1,2',
    codec: '0,1',
    qn: '10000',
    platform: 'web',
    ptype: '8',
    dolby: '5',
    panorama: '1',
  })
  const res = await fetch(`${getBridgeBase()}/xlive/web-room/v2/index/getRoomPlayInfo?${qs}`)
  const json = (await res.json()) as {
    code: number
    data?: { playurl_info?: { playurl?: { stream?: StreamProtocol[] } } }
  }
  const streams = json.data?.playurl_info?.playurl?.stream
  if (json.code !== 0 || !streams) return []

  const out: PlayLine[] = []
  const order: { proto: string; weight: number }[] = [
    { proto: 'http_hls', weight: 2 },
    { proto: 'http_stream', weight: 1 },
  ]

  for (const item of order) {
    for (const st of streams) {
      if (st.protocol_name !== item.proto) continue
      for (const f of st.format || []) {
        const codec = f.codec?.find((c) => c.codec_name === 'avc') || f.codec?.[0]
        const info = codec?.url_info?.[0]
        if (!codec || !info) continue
        out.push({
          url: info.host + codec.base_url + info.extra,
          label: `${item.proto === 'http_hls' ? 'HLS' : 'FLV'} · ${f.format_name}${codec.codec_name === 'avc' ? '' : ` · ${codec.codec_name}`}`,
        })
      }
    }
  }
  return out
}

/** Nhận số phòng từ nhiều kiểu nhập: "12345", "https://live.bilibili.com/12345?x=1". */
export function parseRoomId(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  if (/^\d{3,}$/.test(t)) return Number(t)
  const m = t.match(/(?:live\.bilibili\.com\/|room\/)(\d{3,})/)
  if (m) return Number(m[1])
  return null
}
