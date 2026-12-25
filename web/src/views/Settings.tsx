import { useEffect, useState } from 'react'
import { Check, Copy, Download, Info, ListOrdered, Loader2, LogIn, LogOut, Plug, Settings2, Share, Smartphone, Tv, UserRound } from 'lucide-react'
import { getBridgeBase, isBridgeConfigured, setBridgeBase, testBridge } from '../lib/bili'
import { biliApi, getSid, type BiliUser } from '../lib/biliVideo'
import { BiliLogin } from '../components/BiliLogin'
import { OrderList, type OrderItem } from '../components/OrderList'
import { HOME_SECTIONS } from '../lib/layout'
import { BILI_ROWS } from '../lib/biliVideo'
import { BrandSettings } from '../components/BrandSettings'
import { HeroSettings } from '../components/HeroSettings'
import { BiliContentSettings } from '../components/BiliContentSettings'
import { useSiteEditable } from '../lib/site'
import { isIOS, isStandalone, promptInstall, useCanPrompt } from '../lib/pwa'

const NAV_ITEMS = [
  { id: 'home', label: 'Trang chủ' },
  { id: 'browse', label: 'Kênh' },
  { id: 'bili', label: 'Bilibili' },
  { id: 'phimngan', label: 'Phim ngắn' },
  { id: 'lichphatsong', label: 'Lịch phát sóng' },
  { id: 'library', label: 'Thư viện' },
  { id: 'import', label: 'Nhập nguồn' },
]

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-5 rounded-2xl border border-white/[0.08] bg-ink-900/70 p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-title text-[15px] font-bold text-chalk-100">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}

/** Cài đặt: cầu nối Bilibili, tài khoản bilibili.tv. */
export function Settings() {
  const [bridgeInput, setBridgeInput] = useState(getBridgeBase())
  const [bridgeMsg, setBridgeMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [user, setUser] = useState<BiliUser | null | undefined>(undefined)
  const [loginOpen, setLoginOpen] = useState(false)
  const { canEdit } = useSiteEditable()
  const [rev, setRev] = useState(0)

  useEffect(() => {
    let alive = true
    biliApi
      .me('tv', true)
      .then((r) => alive && setUser(r.login ? r.user || null : null))
      .catch(() => alive && setUser(null))
    return () => {
      alive = false
    }
  }, [rev])

  const check = async (save: boolean) => {
    setTesting(true)
    setBridgeMsg(null)
    const url = bridgeInput.trim().replace(/\/+$/, '')
    const r = await testBridge(url)
    setTesting(false)
    if (r.ok && save) {
      setBridgeBase(url)
      setBridgeInput(getBridgeBase())
      setRev((n) => n + 1)
    }
    setBridgeMsg({ ok: r.ok, text: r.ok ? (save ? 'Kết nối được, đã lưu.' : 'Kết nối được.') : `Chưa gọi được (${r.detail}).` })
  }

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 pb-24 pt-5 lg:pb-10">
      <h1 className="mb-5 flex items-center gap-2 font-title text-2xl font-bold text-chalk-100">
        <Settings2 className="text-gold-500" size={22} /> Cài đặt
      </h1>

      <InstallWeb />

      <AppDownload />

      {canEdit && (
        <>
      <BrandSettings Card={Card} />

      <HeroSettings Card={Card} />

      <BiliContentSettings Card={Card} />

      <Card title="Cầu nối Bilibili" icon={<Plug size={16} className="text-gold-500" />}>
        <p className="text-[12.5px] leading-relaxed text-chalk-400">
          Bilibili không cho web ở tên miền khác gọi thẳng, nên SóngTV đi qua một cầu nối nhỏ chạy trên VPS của bạn
          (thư mục <span className="font-mono text-chalk-200">web/bilibili-bridge</span>, chạy{' '}
          <span className="font-mono text-chalk-200">node server.js</span>). Trang web chạy https thì cầu nối cũng phải https.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={bridgeInput}
            onChange={(e) => setBridgeInput(e.target.value)}
            placeholder="https://bili.tenmiencuaban.com"
            className="w-full min-w-0 rounded-lg border border-white/[0.09] bg-ink-950 px-3 py-2.5 font-mono text-[12.5px] text-chalk-100 outline-none placeholder:text-chalk-500 sm:w-auto sm:flex-1"
          />
          <button
            onClick={() => void check(true)}
            className="flex items-center gap-1.5 rounded-lg bg-gold-500 px-3.5 py-2.5 text-[13px] font-semibold text-ink-950 transition hover:brightness-110"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Kiểm tra & lưu
          </button>
          <button
            onClick={() => {
              setBridgeBase('')
              setBridgeInput(getBridgeBase())
              setBridgeMsg({ ok: true, text: `Đã xoá, dùng địa chỉ mặc định: ${getBridgeBase()}` })
              setRev((n) => n + 1)
            }}
            className="rounded-lg bg-white/[0.06] px-3.5 py-2.5 text-[13px] text-chalk-300 transition hover:bg-white/[0.12]"
          >
            Đặt lại
          </button>
        </div>
        {bridgeMsg && (
          <p className={`mt-2 text-[12.5px] ${bridgeMsg.ok ? 'text-jade-500' : 'text-red-300'}`}>{bridgeMsg.text}</p>
        )}
        {!isBridgeConfigured() && !bridgeMsg && (
          <p className="mt-2 text-[12px] text-chalk-500">Đang dùng địa chỉ mặc định {getBridgeBase()} (cầu nối đặt cùng tên miền).</p>
        )}
      </Card>

      <Card title="Tài khoản bilibili.tv" icon={<UserRound size={16} className="text-gold-500" />}>
        {user === undefined ? (
          <p className="flex items-center gap-2 text-sm text-chalk-400">
            <Loader2 size={14} className="animate-spin" /> Đang kiểm tra…
          </p>
        ) : user ? (
          <div className="flex flex-wrap items-center gap-3">
            {user.face && <img src={user.face} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-chalk-100">{user.name}</p>
              <p className="font-mono text-[11px] text-chalk-400">UID {user.id}</p>
            </div>
            <button
              onClick={async () => {
                await biliApi.logout('tv').catch(() => undefined)
                setUser(null)
              }}
              className="flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3.5 py-2 text-[13px] text-chalk-200 hover:bg-white/[0.12]"
            >
              <LogOut size={14} /> Đăng xuất
            </button>
            <SidRow />
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <p className="text-[13px] text-chalk-400 sm:flex-1">
              Đăng nhập để xem chất lượng cao hơn và video mới từ các kênh bạn theo dõi. Cookie chỉ lưu trên cầu nối của bạn.
            </p>
            <button
              onClick={() => setLoginOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-gold-500 px-3.5 py-2 text-[13px] font-semibold text-ink-950"
            >
              <LogIn size={14} /> Đăng nhập
            </button>
          </div>
        )}
      </Card>
        </>
      )}

      <Card title="Sắp xếp" icon={<ListOrdered size={16} className="text-gold-500" />}>
        <p className="mb-3 text-[12.5px] text-chalk-400">Kéo thả hoặc bấm mũi tên để đổi thứ tự, bấm hình con mắt để ẩn. Lưu ngay, và đồng bộ sang các thiết bị khác nếu đã đăng nhập tài khoản SóngTV.</p>
        <OrderList layoutKey="home" title="Các mục trên Trang chủ" items={HOME_SECTIONS} />
        <OrderList layoutKey="nav" title="Thanh bên (điện thoại: thanh dưới)" items={NAV_ITEMS} hideable={false} />
        <OrderList layoutKey="bili" title="Các hàng video Bilibili" items={BILI_ROWS} />
        {user && <ChannelOrder />}
      </Card>

      <Card title="Giới thiệu" icon={<Info size={16} className="text-gold-500" />}>
        <p className="text-[12.5px] leading-relaxed text-chalk-400">
          {canEdit
            ? 'Trình phát: danh sách kênh truyền hình lấy từ dữ liệu công khai của iptv-org, video Bilibili phát từ bilibili.tv qua cầu nối của bạn. Cài đặt được lưu trong trình duyệt này.'
            : 'Xem truyền hình, phim và video Bilibili vietsub trên web, điện thoại và Android TV. Đăng nhập tài khoản để lưu yêu thích và xem tiếp trên mọi thiết bị.'}
        </p>
      </Card>

      {loginOpen && <BiliLogin site="tv" onClose={() => setLoginOpen(false)} onDone={(u) => setUser(u)} />}
    </div>
  )
}

/** Mã phiên với cầu nối — dán vào app Android (Cài đặt → Tài khoản bilibili.tv → Mã phiên từ web) để dùng chung đăng nhập. */
function SidRow() {
  const [copied, setCopied] = useState(false)
  const sid = getSid()
  return (
    <div className="mt-2 w-full rounded-xl bg-white/[0.04] px-3 py-2.5">
      <p className="text-[12px] text-chalk-400">Mã phiên (cho app Android) — dán vào app để dùng chung tài khoản này, không cần đăng nhập lại:</p>
      <div className="mt-1.5 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-chalk-100">{sid}</code>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(sid).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-white/[0.07] px-2.5 py-1.5 text-[12px] text-chalk-200 hover:bg-white/[0.12]"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Đã chép' : 'Chép'}
        </button>
      </div>
    </div>
  )
}

/** Thứ tự kênh Bilibili đang theo dõi (nút lọc ở trang Bilibili → Kênh đang theo dõi). */
function ChannelOrder() {
  const [items, setItems] = useState<OrderItem[] | null>(null)
  useEffect(() => {
    let alive = true
    biliApi
      .feed(1)
      .then((r) => alive && setItems((r.channels || []).map((c) => ({ id: c.id, label: c.name, face: c.face }))))
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [])
  if (items === null)
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-chalk-400">
        <Loader2 size={13} className="animate-spin" /> Đang tải kênh đang theo dõi…
      </p>
    )
  if (!items.length) return null
  return <OrderList layoutKey="biliChannels" title={`Kênh Bilibili đang theo dõi · ${items.length}`} items={items} />
}

/** Cài web lên màn hình chính (dùng như app, nhất là iPhone không cài được APK). */
function InstallWeb() {
  const canPrompt = useCanPrompt()
  const [done, setDone] = useState(isStandalone())
  if (done) return null
  const ios = isIOS()
  return (
    <Card title="Cài lên màn hình chính" icon={<Smartphone size={16} className="text-gold-500" />}>
      <p className="mb-3 text-[13px] leading-relaxed text-chalk-400">
        Dùng web như một app: có biểu tượng trên màn hình chính, mở toàn màn hình không có thanh địa chỉ. Hợp với iPhone / iPad (không cài được APK).
      </p>
      {canPrompt ? (
        <button
          onClick={async () => setDone(await promptInstall())}
          className="flex items-center gap-2 rounded-xl bg-gold-500 px-4 py-3 text-[13.5px] font-semibold text-ink-950 hover:brightness-110"
        >
          <Download size={16} /> Cài app web
        </button>
      ) : ios ? (
        <ol className="grid gap-2 text-[13px] text-chalk-200">
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold">1</span>
            Mở trang này bằng <b>Safari</b> (Chrome trên iPhone: bấm nút <Share size={14} className="inline" /> ở thanh địa chỉ cũng được)
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold">2</span>
            Bấm nút Chia sẻ <Share size={14} className="inline" /> → <b>Thêm vào MH chính</b>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold">3</span>
            Bấm <b>Thêm</b> — biểu tượng AnTV hiện trên màn hình chính
          </li>
        </ol>
      ) : (
        <p className="text-[13px] text-chalk-300">
          Trên Chrome: menu <b>⋮</b> → <b>Cài đặt ứng dụng</b> (hoặc <b>Thêm vào màn hình chính</b>). Điện thoại Android cũng có thể tải APK ở thẻ bên dưới.
        </p>
      )}
    </Card>
  )
}

type AppInfo = { versionName: string; versionCode: number; size: number; published: string; name: string }

/** Tải APK mới nhất (một file dùng chung cho điện thoại và Android TV), lấy từ Releases qua cầu nối. */
function AppDownload() {
  const [info, setInfo] = useState<AppInfo | null | undefined>(undefined)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const base = getBridgeBase()
  const apk = `${base}/app/apk`

  useEffect(() => {
    let alive = true
    fetch(`${base}/app/latest`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return
        if (j.code === 0 && j.data) setInfo(j.data)
        else {
          setInfo(null)
          setErr(j.message || 'Chưa có bản APK')
        }
      })
      .catch(() => {
        if (!alive) return
        setInfo(null)
        setErr('Không kết nối được máy chủ')
      })
    return () => {
      alive = false
    }
  }, [base])

  const mb = info ? `${(info.size / 1024 / 1024).toFixed(1)} MB` : ''
  const day = info?.published ? new Date(info.published).toLocaleDateString('vi-VN') : ''
  const btn = 'flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-[13.5px] font-semibold transition'
  return (
    <Card title="Tải app Android" icon={<Download size={16} className="text-gold-500" />}>
      {info === undefined ? (
        <p className="flex items-center gap-2 text-sm text-chalk-400">
          <Loader2 size={14} className="animate-spin" /> Đang kiểm tra bản mới nhất…
        </p>
      ) : info ? (
        <>
          <p className="mb-3 text-[13px] text-chalk-400">
            Bản mới nhất <span className="font-semibold text-chalk-100">{info.versionName}</span> · {mb} · phát hành {day}. Một file cài được cho cả
            điện thoại và Android TV, cài đè lên bản cũ không mất dữ liệu.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <a href={apk} download={info.name} className={`${btn} bg-gold-500 text-ink-950 hover:brightness-110`}>
              <Smartphone size={16} /> Tải cho điện thoại Android
            </a>
            <a href={apk} download={info.name} className={`${btn} bg-white/[0.08] text-chalk-100 hover:bg-white/[0.14]`}>
              <Tv size={16} /> Tải cho Android TV
            </a>
          </div>
          <div className="mt-3 rounded-lg bg-white/[0.04] px-3 py-2.5 text-[12px] leading-relaxed text-chalk-400">
            Cài trên TV: mở app <span className="text-chalk-200">Downloader</span> (hoặc trình duyệt trên TV), nhập địa chỉ{' '}
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(apk)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              className="inline-flex items-center gap-1 rounded bg-ink-950 px-1.5 py-0.5 font-mono text-[11.5px] text-gold-300"
            >
              {apk} {copied ? <Check size={11} /> : <Copy size={11} />}
            </button>{' '}
            rồi cài. Lần đầu Android hỏi quyền "cài ứng dụng không rõ nguồn gốc", bấm Cho phép.
          </div>
        </>
      ) : (
        <p className="text-[13px] text-chalk-400">Chưa tải được thông tin app ({err}). Thử lại sau.</p>
      )}
    </Card>
  )
}
