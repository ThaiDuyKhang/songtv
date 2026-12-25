import { useState } from 'react'
import { Check, Loader2, TvMinimalPlay } from 'lucide-react'
import { saveSite, useSite } from '../lib/site'

const ROWS: [string, string, string][] = [
  ['recommend', 'Đề xuất cho bạn', 'gợi ý chung của Bilibili'],
  ['timeline', 'Anime mới cập nhật', 'lịch phát anime'],
  ['kw:lồng tiếng', 'Phim lồng tiếng', 'tìm theo từ khoá'],
  ['kw:phim ngắn', 'Phim ngắn', 'tìm theo từ khoá'],
  ['kw:vietsub', 'Vietsub', 'tìm theo từ khoá'],
  ['kw:hoạt hình', 'Hoạt hình', 'tìm theo từ khoá'],
  ['kw:hài hước', 'Hài hước', 'tìm theo từ khoá'],
  ['kw:âm nhạc', 'Âm nhạc', 'tìm theo từ khoá'],
]

/**
 * Cài đặt → Nội dung Bilibili (quản trị): chọn hàng nào được lấy từ Bilibili. Tắt hết = chỉ hiện kênh và video
 * của tài khoản Bilibili đang theo dõi — cầu nối không gửi các yêu cầu kia nữa (bớt bị Bilibili chặn). Áp dụng web + app.
 */
export function BiliContentSettings({ Card }: { Card: (p: { title: string; icon: React.ReactNode; children: React.ReactNode }) => React.ReactElement }) {
  const site = useSite()
  const on = new Set(String(site.biliRows ?? '').split(',').map((x) => x.trim()).filter(Boolean))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const save = async (patch: { biliRows?: string; biliSearch?: string; pineDrama?: string; epg?: string }) => {
    setBusy(true)
    setMsg('')
    try {
      await saveSite(patch)
      setMsg('Đã lưu — web đổi khi tải lại trang, app đổi khi mở lại.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const toggle = (k: string) => {
    const next = new Set(on)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    void save({ biliRows: ROWS.map((r) => r[0]).filter((x) => next.has(x)).join(',') })
  }
  const followingOnly = on.size === 0
  return (
    <Card title="Nội dung Bilibili" icon={<TvMinimalPlay size={16} className="text-gold-500" />}>
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          onClick={() => void save({ biliRows: '' })}
          className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition ${followingOnly ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.07] text-chalk-200 hover:bg-white/[0.12]'}`}
        >
          Chỉ kênh đang theo dõi
        </button>
        <button
          onClick={() => void save({ biliRows: ROWS.map((r) => r[0]).join(',') })}
          className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition ${on.size === ROWS.length ? 'bg-gold-500 text-ink-950' : 'bg-white/[0.07] text-chalk-200 hover:bg-white/[0.12]'}`}
        >
          Hiện tất cả
        </button>
      </div>
      <p className="mb-2 text-[12.5px] text-chalk-400">
        Luôn có: <b className="text-chalk-200">Mới từ kênh bạn theo dõi</b>, Xem tiếp, kênh đang theo dõi. Các hàng dưới đây mỗi hàng là thêm yêu cầu tới Bilibili —
        tắt bớt để máy chủ ít bị Bilibili chặn.
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {ROWS.map(([k, label, hint]) => (
          <label key={k} className="flex cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 hover:bg-white/[0.06]">
            <input type="checkbox" checked={on.has(k)} onChange={() => toggle(k)} className="h-4 w-4 accent-[#f2b950]" />
            <span className="min-w-0">
              <span className="block text-[13.5px] text-chalk-100">{label}</span>
              <span className="block text-[11.5px] text-chalk-500">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 hover:bg-white/[0.06]">
        <input type="checkbox" checked={site.biliSearch !== '0'} onChange={(e) => void save({ biliSearch: e.target.checked ? '1' : '0' })} className="h-4 w-4 accent-[#f2b950]" />
        <span>
          <span className="block text-[13.5px] text-chalk-100">Cho tìm kiếm video, kênh Bilibili</span>
          <span className="block text-[11.5px] text-chalk-500">Tắt: chỉ dán link video, ô tìm ở thanh trên chỉ tìm kênh truyền hình</span>
        </span>
      </label>
      <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 hover:bg-white/[0.06]">
        <input type="checkbox" checked={site.pineDrama !== '0'} onChange={(e) => void save({ pineDrama: e.target.checked ? '1' : '0' })} className="h-4 w-4 accent-[#f2b950]" />
        <span>
          <span className="block text-[13.5px] text-chalk-100">Phim ngắn PineDrama</span>
          <span className="block text-[11.5px] text-chalk-500">Mục Phim ngắn + hàng ở trang chủ (web và app). Danh mục tự cập nhật mỗi 4 giờ, chỉ phát tập có link miễn phí</span>
        </span>
      </label>
      <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 py-2.5 hover:bg-white/[0.06]">
        <input type="checkbox" checked={site.epg !== '0'} onChange={(e) => void save({ epg: e.target.checked ? '1' : '0' })} className="h-4 w-4 accent-[#f2b950]" />
        <span>
          <span className="block text-[13.5px] text-chalk-100">Lịch phát sóng (EPG)</span>
          <span className="block text-[11.5px] text-chalk-500">Mục Lịch phát sóng (web và app). Cần đặt nguồn XMLTV trong data/epg-sources.txt trên máy chủ</span>
        </span>
      </label>
      <p className="mt-3 flex items-center gap-2 text-[12.5px] text-chalk-400">
        {busy ? <Loader2 size={14} className="animate-spin" /> : msg ? <Check size={14} className="text-jade-500" /> : null}
        {busy ? 'Đang lưu…' : msg || 'Áp dụng cho mọi người, trên web, điện thoại và Android TV.'}
      </p>
    </Card>
  )
}
