import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Loader2, LogIn, LogOut, Settings2, TvMinimalPlay, UserRound } from 'lucide-react'
import { isBridgeConfigured } from '../lib/bili'
import { biliApi, type BiliTarget, type BiliUser } from '../lib/biliVideo'
import { BiliVideoPlayer } from '../components/BiliVideoPlayer'
import { BiliLogin } from '../components/BiliLogin'
import { BiliVideos } from './BiliVideos'

/** Trang Bilibili: video bilibili.tv (Bstation — có tiếng Việt). Cấu hình cầu nối nằm ở Cài đặt. */
export type BiliReq =
  | { kind: 'channel'; id: string; name: string; n: number }
  | { kind: 'video'; target: BiliTarget; n: number }
  | { kind: 'section'; section: 'explore' | 'following'; n: number }
  | { kind: 'login'; n: number }

export function Bilibili({ onOpenSettings, req }: { onOpenSettings: () => void; req?: BiliReq | null }) {
  const [user, setUser] = useState<BiliUser | null | undefined>(undefined)
  const [loginOpen, setLoginOpen] = useState(false)
  const [target, setTarget] = useState<BiliTarget | null>(null)
  const [channelReq, setChannelReq] = useState<{ id: string; name: string; n: number } | null>(null)
  const [sectionReq, setSectionReq] = useState<{ section: 'explore' | 'following'; n: number } | null>(
    req?.kind === 'section' ? { section: req.section, n: req.n } : null,
  )
  const [bridgeError, setBridgeError] = useState('')
  // Yêu cầu từ ô tìm kiếm ở thanh trên: mở kênh hoặc video
  const [seenReq, setSeenReq] = useState(0)
  const [wantLogin, setWantLogin] = useState(req?.kind === 'login')
  if (req && req.n !== seenReq) {
    setSeenReq(req.n)
    if (req.kind === 'channel') setChannelReq({ id: req.id, name: req.name, n: req.n })
    else if (req.kind === 'section') setSectionReq({ section: req.section, n: req.n })
    else if (req.kind === 'login') {
      // mở từ menu tài khoản: chưa đăng nhập Bilibili thì bật hộp đăng nhập (đang kiểm tra thì chờ kết quả)
      if (user === null) setLoginOpen(true)
      else if (user === undefined) setWantLogin(true)
    }
    else setTarget(req.target)
  }

  if (wantLogin && user !== undefined) {
    setWantLogin(false)
    if (user === null) setLoginOpen(true)
  }

  useEffect(() => {
    let alive = true
    biliApi
      .me('tv')
      .then((r) => {
        if (!alive) return
        setUser(r.login ? r.user || null : null)
      })
      .catch((e: Error) => {
        if (!alive) return
        setUser(null)
        setBridgeError(e.message)
      })
    return () => {
      alive = false
    }
  }, [])

  const clearChannelReq = useCallback(() => setChannelReq(null), [])

  const logout = async () => {
    await biliApi.logout('tv').catch(() => undefined)
    setUser(null)
  }

  return (
    <div className="w-full px-[clamp(0.75rem,4vw,2.25rem)] pb-24 pt-5 lg:pb-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-title text-2xl font-bold text-chalk-100">
            <TvMinimalPlay className="text-gold-500" size={22} /> Bilibili
          </h1>
          <p className="mt-1 text-sm text-chalk-400">Video, phim, anime từ bilibili.tv — có phụ đề và lồng tiếng Việt.</p>
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className="flex items-center gap-2 rounded-full bg-white/[0.07] py-1 pl-1 pr-3 text-[12.5px] text-chalk-200">
                {user.face ? (
                  <img src={user.face} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full object-cover" />
                ) : (
                  <UserRound size={16} className="ml-1.5" />
                )}
                <span className="max-w-[160px] truncate">{user.name}</span>
              </span>
              <button
                onClick={() => void logout()}
                title="Đăng xuất bilibili.tv"
                className="rounded-full bg-white/[0.07] p-2 text-chalk-300 transition hover:bg-white/[0.12]"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <button
              onClick={() => setLoginOpen(true)}
              className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3.5 py-2 text-sm font-semibold text-ink-950 transition hover:brightness-110"
            >
              {user === undefined ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Đăng nhập bilibili.tv
            </button>
          )}
        </div>
      </header>

      {(bridgeError || !isBridgeConfigured()) && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-gold-500/25 bg-gold-500/[0.07] px-3.5 py-2.5 text-[13px] text-chalk-200">
          <span>
            {bridgeError ? `Chưa gọi được cầu nối Bilibili (${bridgeError}).` : 'Chưa thiết lập cầu nối Bilibili.'}
          </span>
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-full bg-gold-500 px-3 py-1.5 text-[12.5px] font-semibold text-ink-950"
          >
            <Settings2 size={13} /> Mở Cài đặt
          </button>
        </div>
      )}

      <BiliVideos
        key={user?.id || 'guest'}
        user={user}
        channelReq={channelReq}
        sectionReq={sectionReq}
        onChannelConsumed={clearChannelReq}
        onOpen={setTarget}
        onLogin={() => setLoginOpen(true)}
      />

      <p className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-chalk-500">
        Video phát từ bilibili.tv qua cầu nối của bạn; chất lượng tuỳ video, tài khoản và mạng.
        <a href="https://www.bilibili.tv/vi" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline decoration-dotted">
          bilibili.tv <ExternalLink size={11} />
        </a>
      </p>

      {target && (
        <BiliVideoPlayer
          key={`${target.kind}:${target.id}:${target.ep || ''}:${user?.id || ''}`}
          target={target}
          onClose={() => setTarget(null)}
          onLogin={() => setLoginOpen(true)}
          onChannel={(_s, id, name) => setChannelReq({ id, name, n: Date.now() })}
        />
      )}
      {loginOpen && <BiliLogin site="tv" onClose={() => setLoginOpen(false)} onDone={(u) => setUser(u)} />}
    </div>
  )
}
