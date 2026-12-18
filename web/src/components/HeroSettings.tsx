import { useState } from 'react'
import { Check, Loader2, MonitorPlay } from 'lucide-react'
import { saveSite, useSite } from '../lib/site'

const seg = (on: boolean) =>
  `flex-1 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${on ? 'bg-gold-500 text-ink-950' : 'text-chalk-300 hover:bg-white/[0.06] hover:text-chalk-100'}`

function Segment({ label, hint, value, options, onChange }: { label: string; hint?: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-medium text-chalk-300">{label}</p>
      <div className="flex gap-1 rounded-xl bg-white/[0.05] p-1">
        {options.map(([v, t]) => (
          <button key={v} type="button" onClick={() => onChange(v)} className={seg(value === v)}>
            {t}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1 text-[11.5px] text-chalk-500">{hint}</p>}
    </div>
  )
}

/** Cài đặt → Hero trang chủ (quản trị): nội dung, cách hiện poster, hiệu ứng, tốc độ — áp dụng cho web và app. */
export function HeroSettings({ Card }: { Card: (p: { title: string; icon: React.ReactNode; children: React.ReactNode }) => React.ReactElement }) {
  const site = useSite()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const set = async (k: 'heroMode' | 'heroFit' | 'heroZoom' | 'heroInterval' | 'heroCount', v: string) => {
    setBusy(k)
    setMsg('')
    try {
      await saveSite({ [k]: v })
      setMsg('Đã lưu — web đổi ngay, app đổi khi mở lại.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <Card title="Hero trang chủ" icon={<MonitorPlay size={16} className="text-gold-500" />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Segment
          label="Nội dung banner"
          value={site.heroMode || 'both'}
          options={[
            ['both', 'Cả hai'],
            ['tv', 'Kênh TV'],
            ['movies', 'Phim Bilibili'],
          ]}
          onChange={(v) => void set('heroMode', v)}
          hint="Cả hai: xen kẽ phim mới và kênh VN lớn (VTV1, HTV7, VTV3, HTV9…)"
        />
        <Segment
          label="Poster dọc (phim, anime)"
          value={site.heroFit || 'cover'}
          options={[
            ['cover', 'Phủ kín khung'],
            ['poster', 'Nền mờ + poster'],
          ]}
          onChange={(v) => void set('heroFit', v)}
        />
        <Segment
          label="Hiệu ứng zoom ảnh nền"
          value={site.heroZoom === '0' ? '0' : '1'}
          options={[
            ['1', 'Bật'],
            ['0', 'Tắt'],
          ]}
          onChange={(v) => void set('heroZoom', v)}
          hint="Ảnh phóng chậm, logo kênh nhấp nhô nhẹ"
        />
        <Segment
          label="Thời gian mỗi slide"
          value={site.heroInterval || '8'}
          options={[
            ['5', '5 giây'],
            ['8', '8 giây'],
            ['12', '12 giây'],
            ['20', '20 giây'],
          ]}
          onChange={(v) => void set('heroInterval', v)}
        />
        <Segment
          label="Số slide"
          value={site.heroCount || '10'}
          options={[
            ['4', '4'],
            ['6', '6'],
            ['10', '10'],
            ['14', '14'],
          ]}
          onChange={(v) => void set('heroCount', v)}
        />
      </div>
      <p className="mt-3 flex items-center gap-2 text-[12.5px] text-chalk-400">
        {busy ? <Loader2 size={14} className="animate-spin" /> : msg ? <Check size={14} className="text-jade-500" /> : null}
        {busy ? 'Đang lưu…' : msg || 'Áp dụng cho mọi người, trên web, điện thoại và Android TV.'}
      </p>
    </Card>
  )
}
