import { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, LogIn, LogOut, Plug, Radio, Settings2, UserRound } from 'lucide-react'
import { fetchRoom, getBridgeBase, isBridgeConfigured, setBridgeBase, testBridge, type BiliRoom } from '../lib/bili'
import { SITE_NAME, biliApi, type BiliSite, type BiliTarget, type BiliUser } from '../lib/biliVideo'
import { BiliPlayer } from '../components/BiliPlayer'
import { BiliVideoPlayer } from '../components/BiliVideoPlayer'
import { BiliLogin } from '../components/BiliLogin'
import { BiliLive } from './BiliLive'
import { BiliVideos } from './BiliVideos'

type Tab = BiliSite | 'live'
const LS_TAB = 'songtv.biliTab'

const TABS: { id: Tab; label: string }[] = [
  { id: 'tv', label: 'bilibili.tv' },
  { id: 'cn', label: 'bilibili.com' },
  { id: 'live', label: 'Live' },
]

function readTab(): Tab {
  try {
    const v = localStorage.getItem(LS_TAB)
    if (v === 'tv' || v === 'cn' || v === 'live') return v
  } catch {
    /* bỏ qua */
  }
  return 'tv'
}

export function Bilibili() {
  const [tab, setTabState] = useState<Tab>(readTab)
  const [users, setUsers] = useState<Record<BiliSite, BiliUser | null | undefined>>({ tv: undefined, cn: undefined })
  const [loginSite, setLoginSite] = useState<BiliSite | null>(null)
  const [target, setTarget] = useState<BiliTarget | null>(null)
  const [room, setRoom] = useState<BiliRoom | null>(null)
  const [bridgeOpen, setBridgeOpen] = useState(false)
  const [bridgeInput, setBridgeInput] = useState(getBridgeBase())
  const [bridgeMsg, setBridgeMsg] = useState('')
  const [testing, setTesting] = useState(false)
  const [bridgeRev, setBridgeRev] = useState(0)
  const [pendingChannel, setPendingChannel] = useState<{ site: BiliSite; id: string; name: string; n: number } | null>(null)

  const setTab = (t: Tab) => {
    setTabState(t)
    try {
      localStorage.setItem(LS_TAB, t)
    } catch {
      /* bỏ qua */
    }
  }

  // Trạng thái đăng nhập từng trang
  useEffect(() => {
    let alive = true
    for (const s of ['tv', 'cn'] as BiliSite[]) {
      biliApi
        .me(s)
        .then((r) => alive && setUsers((u) => ({ ...u, [s]: r.login ? r.user || null : null })))
        .catch(() => alive && setUsers((u) => ({ ...u, [s]: null })))
    }
    return () => {
      alive = false
    }
  }, [bridgeRev])

  const openBridge = useCallback(() => setBridgeOpen(true), [])
  const clearChannelReq = useCallback(() => setPendingChannel(null), [])

  const openLive = async (id: number) => {
    const r = await fetchRoom(id).catch(() => null)
    if (r) setRoom(r)
  }

  const logout = async (s: BiliSite) => {
    await biliApi.logout(s).catch(() => undefined)
    setUsers((u) => ({ ...u, [s]: null }))
  }

  const site: BiliSite | null = tab === 'live' ? null : tab
  const user = site ? users[site] : null

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-24 pt-5 lg:pb-10">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-title text-2xl font-bold text-chalk-100">
            <Radio className="text-gold-500" size={22} /> Bilibili
          </h1>
          <p className="mt-1 text-sm text-chalk-400">Tìm và xem video bilibili.tv, bilibili.com, cùng các phòng live.</p>
        </div>
        {site && (
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <span className="flex items-center gap-2 rounded-full bg-white/[0.07] py-1 pl-1 pr-3 text-[12.5px] text-chalk-200">
                  {user.face ? (
                    <img src={user.face} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full object-cover" />
                  ) : (
                    <UserRound size={16} className="ml-1.5" />
                  )}
                  <span className="max-w-[140px] truncate">{user.name}</span>
                </span>
                <button
                  onClick={() => void logout(site)}
                  title={`Đăng xuất ${SITE_NAME[site]}`}
                  className="rounded-full bg-white/[0.07] p-2 text-chalk-300 transition hover:bg-white/[0.12]"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <button
                onClick={() => setLoginSite(site)}
                className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3.5 py-2 text-sm font-semibold text-ink-950 transition hover:brightness-110"
              >
                {user === undefined ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Đăng nhập{' '}
                {SITE_NAME[site]}
              </button>
            )}
          </div>
        )}
      </header>

      <div className="mb-4 inline-flex rounded-xl bg-ink-900 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-[13px] font-medium transition ${
              tab === t.id ? 'bg-white/10 text-gold-400' : 'text-chalk-400 hover:text-chalk-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-4 rounded-xl border border-white/[0.09] bg-ink-900/70">
        <button
          onClick={() => setBridgeOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
        >
          <span className="flex items-center gap-2 text-[12.5px] text-chalk-300">
            <Plug size={14} className="text-gold-500" />
            Cầu nối dữ liệu:{' '}
            <span className="font-mono text-[11.5px] text-chalk-400">
              {isBridgeConfigured() ? getBridgeBase() : 'chưa thiết lập — bấm để cấu hình'}
            </span>
          </span>
          <Settings2 size={15} className="shrink-0 text-chalk-400" />
        </button>
        {bridgeOpen && (
          <div className="border-t border-white/[0.07] px-3.5 py-3">
            <p className="text-[12px] leading-relaxed text-chalk-400">
              Bilibili không mở API cho tên miền khác, nên web cần một cầu nối nhỏ chạy trên VPS của bạn.
              Mở thư mục <span className="font-mono text-chalk-200">bilibili-bridge</span> trong bộ source, chạy{' '}
              <span className="font-mono text-chalk-200">node server.js</span>, rồi dán địa chỉ vào đây
              (ví dụ <span className="font-mono text-chalk-200">https://bili.tenmiencuaban.com</span>).
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-chalk-500">
              Lưu ý: trang này chạy https nên cầu nối cũng phải https, không thì trình duyệt chặn.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <input
                value={bridgeInput}
                onChange={(e) => setBridgeInput(e.target.value)}
                placeholder="https://bili.tenmiencuaban.com"
                className="min-w-0 flex-1 rounded-lg border border-white/[0.09] bg-ink-950 px-3 py-2 font-mono text-[12px] text-chalk-100 placeholder:text-chalk-500 outline-none"
              />
              <button
                onClick={async () => {
                  setTesting(true)
                  setBridgeMsg('')
                  const r = await testBridge(bridgeInput.trim().replace(/\/+$/, ''))
                  setTesting(false)
                  setBridgeMsg(r.ok ? 'Kết nối được, đã lưu.' : `Chưa gọi được (${r.detail}).`)
                  if (r.ok) {
                    setBridgeBase(bridgeInput)
                    setBridgeInput(getBridgeBase())
                    setBridgeRev((n) => n + 1)
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-2 text-[12.5px] font-semibold text-ink-950 transition hover:brightness-110"
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Kiểm tra & lưu
              </button>
              <button
                onClick={() => {
                  setBridgeBase('')
                  setBridgeInput(getBridgeBase())
                  setBridgeMsg(`Đã xoá, dùng địa chỉ mặc định: ${getBridgeBase()}`)
                  setBridgeRev((n) => n + 1)
                }}
                className="rounded-lg bg-white/[0.06] px-3 py-2 text-[12.5px] text-chalk-300 transition hover:bg-white/[0.12]"
              >
                Đặt lại
              </button>
            </div>
            {bridgeMsg && <p className="mt-2 text-[12px] text-gold-400">{bridgeMsg}</p>}
          </div>
        )}
      </div>

      {tab === 'live' ? (
        <BiliLive key={`live:${bridgeRev}`} onBridgeError={openBridge} />
      ) : (
        <BiliVideos
          key={`${tab}:${bridgeRev}:${users[tab]?.id || 'guest'}`}
          site={tab}
          user={users[tab]}
          channelReq={pendingChannel && pendingChannel.site === tab ? pendingChannel : null}
          onChannelConsumed={clearChannelReq}
          onOpen={setTarget}
          onLogin={() => setLoginSite(tab)}
          onLive={(id) => void openLive(id)}
        />
      )}

      <p className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-chalk-500">
        Video phát trực tiếp từ Bilibili qua cầu nối của bạn; chất lượng tuỳ video, tài khoản và mạng.
        <a
          href={tab === 'cn' ? 'https://www.bilibili.com/' : tab === 'live' ? 'https://live.bilibili.com/' : 'https://www.bilibili.tv/vi'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 underline decoration-dotted"
        >
          {tab === 'cn' ? 'bilibili.com' : tab === 'live' ? 'live.bilibili.com' : 'bilibili.tv'} <ExternalLink size={11} />
        </a>
      </p>

      {target && (
        <BiliVideoPlayer
          key={`${target.site}:${target.kind}:${target.id}:${target.ep || ''}:${target.p || ''}:${users[target.site]?.id || ''}`}
          target={target}
          onClose={() => setTarget(null)}
          onLogin={setLoginSite}
          onChannel={(s, id, name) => {
            if (s !== tab) setTab(s)
            setPendingChannel({ site: s, id, name, n: Date.now() })
          }}
        />
      )}
      {room && <BiliPlayer room={room} onClose={() => setRoom(null)} />}
      {loginSite && (
        <BiliLogin
          site={loginSite}
          onClose={() => setLoginSite(null)}
          onDone={(u) => {
            const s = loginSite
            setUsers((prev) => ({ ...prev, [s]: u }))
          }}
        />
      )}
    </div>
  )
}
