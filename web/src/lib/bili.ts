/**
 * Địa chỉ cầu nối Bilibili (thư mục bilibili-bridge trong bộ source, chạy trên VPS).
 *
 * Bilibili không mở API cho tên miền khác, nên web gọi qua cầu nối. Địa chỉ lấy theo thứ tự:
 * dán trong Cài đặt (lưu ở trình duyệt) → VITE_BILI_BRIDGE lúc build → /api trên chính tên miền của web.
 */
const LS_BRIDGE = 'songtv.biliBridge'
/** Đặt sẵn lúc build: VITE_BILI_BRIDGE=https://bili.tenmiencuaban.com npm run build (hoặc file .env). */
const ENV_BASE = String(import.meta.env.VITE_BILI_BRIDGE || '').trim().replace(/\/+$/, '')
const DEFAULT_BASE = ENV_BASE || `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api`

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

/** Gọi thử /health để biết cầu nối có sống và có tính năng bilibili.tv không. */
export async function testBridge(base = getBridgeBase()): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(`${base}/health`, { headers: { accept: 'application/json' } })
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` }
    const json = (await res.json().catch(() => null)) as { ok?: boolean; features?: string[] } | null
    if (!json?.ok) return { ok: false, detail: 'không phải cầu nối SóngTV' }
    if (!json.features?.includes('tv')) return { ok: false, detail: 'cầu nối bản cũ — cập nhật server.js mới' }
    return { ok: true, detail: 'OK' }
  } catch (e) {
    return { ok: false, detail: (e as Error).message }
  }
}
