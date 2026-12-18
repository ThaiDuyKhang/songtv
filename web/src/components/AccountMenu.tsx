import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Clock, Heart, History, Loader2, LogIn, LogOut, RefreshCw, Settings2, ShieldCheck, Smartphone, Smile, TvMinimalPlay, Users, X } from 'lucide-react'
import { Avatar } from './Avatars'
import { AVATARS, defaultAvatar } from '../lib/avatars'
import { setAvatar, useProfile } from '../lib/profile'
import { brandName, loadSite, useSite, useSiteEditable } from '../lib/site'
import { signIn, signOut, syncNow, useSync } from '../lib/sync'
import { biliApi, type BiliUser } from '../lib/biliVideo'
import { isStandalone } from '../lib/pwa'

export type AccountNav = 'fav' | 'recent' | 'continue' | 'following' | 'settings' | 'bili'

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`w-full ${wide ? 'sm:max-w-[460px]' : 'sm:max-w-[400px]'} max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-white/[0.08] bg-ink-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-title text-[18px] font-bold text-chalk-100">{title}</h2>
          <button onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-chalk-400 hover:bg-white/[0.07] hover:text-chalk-100">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Đăng nhập / tạo tài khoản (mở từ nút ở thanh trên). */
function AuthModal({ onClose }: { onClose: () => void }) {
  const brand = brandName(useSite())
  const st = useSync()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async () => {
    setErr('')
    if (mode === 'register' && password !== password2) {
      setErr('Hai lần nhập mật khẩu không khớp')
      return
    }
    setBusy(true)
    try {
      await signIn(username.trim().toLowerCase(), password, mode === 'register')
      if (mode === 'register') setAvatar(defaultAvatar(username.trim().toLowerCase()))
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-xl border border-white/[0.09] bg-ink-950 px-3.5 py-3 text-[15px] text-chalk-100 outline-none placeholder:text-chalk-500 focus:border-gold-500/50'
  const tab = (m: 'login' | 'register', label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(m)
        setErr('')
      }}
      className={`flex-1 rounded-lg py-2 text-[13.5px] font-semibold transition ${mode === m ? 'bg-gold-500 text-ink-950' : 'text-chalk-300 hover:text-chalk-100'}`}
    >
      {label}
    </button>
  )
  return (
    <Modal title={mode === 'login' ? `Đăng nhập ${brand}` : `Tạo tài khoản ${brand}`} onClose={onClose}>
      <div className="mb-4 flex gap-1 rounded-xl bg-white/[0.05] p-1">
        {tab('login', 'Đăng nhập')}
        {tab('register', 'Đăng ký')}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="grid gap-2.5"
      >
        {st.message && <p className="rounded-lg bg-gold-500/10 px-3 py-2 text-[12.5px] text-gold-300">{st.message}</p>}
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Tên đăng nhập"
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
          className={field}
        />
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          placeholder={mode === 'register' ? 'Mật khẩu (tối thiểu 6 ký tự)' : 'Mật khẩu'}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          className={field}
        />
        {mode === 'register' && (
          <input value={password2} onChange={(e) => setPassword2(e.target.value)} type="password" placeholder="Nhập lại mật khẩu" autoComplete="new-password" className={field} />
        )}
        {mode === 'register' && <p className="text-[11.5px] text-chalk-500">Tên đăng nhập: 3–32 ký tự, chữ thường không dấu, số, dấu chấm hoặc gạch dưới.</p>}
        {err && <p className="text-[13px] text-red-300">{err}</p>}
        <button
          type="submit"
          disabled={busy || !username || !password || (mode === 'register' && !password2)}
          className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-gold-500 py-3 text-[14.5px] font-bold text-ink-950 transition hover:brightness-110 disabled:opacity-50"
        >
          {busy && <Loader2 size={16} className="animate-spin" />} {mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}
        </button>
      </form>
      <p className="mt-4 text-center text-[12px] leading-relaxed text-chalk-500">
        Lưu yêu thích, video đang xem dở và kênh theo dõi. Đăng nhập cùng tài khoản trên điện thoại, TV là xem tiếp được.
      </p>
    </Modal>
  )
}

function AvatarPicker({ current, onClose }: { current: string; onClose: () => void }) {
  return (
    <Modal title="Chọn ảnh đại diện" onClose={onClose} wide>
      <div className="grid grid-cols-4 gap-3">
        {AVATARS.map((a) => (
          <button
            key={a.id}
            onClick={() => {
              setAvatar(a.id)
              onClose()
            }}
            className={`relative flex flex-col items-center gap-1.5 rounded-xl p-2 transition hover:bg-white/[0.06] ${a.id === current ? 'bg-white/[0.06] ring-2 ring-gold-500' : ''}`}
          >
            <Avatar id={a.id} size={58} />
            <span className="text-[11.5px] text-chalk-300">{a.name}</span>
            {a.id === current && (
              <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gold-500 text-ink-950">
                <Check size={12} strokeWidth={3} />
              </span>
            )}
          </button>
        ))}
      </div>
    </Modal>
  )
}

/** Nút tài khoản ở thanh trên: "Đăng nhập" khi chưa đăng nhập, ảnh đại diện + menu khi đã đăng nhập. */
export function AccountMenu({ onNav }: { onNav: (to: AccountNav) => void }) {
  const st = useSync()
  const profile = useProfile()
  const { canEdit } = useSiteEditable()
  const [auth, setAuth] = useState(false)
  const [pick, setPick] = useState(false)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // đăng nhập / đăng xuất → hỏi lại cầu nối xem có quyền quản trị không
  useEffect(() => {
    void loadSite()
  }, [st.user])
  // tài khoản bilibili.tv (đăng nhập ở cầu nối) — hỏi lại mỗi lần mở menu
  const [bili, setBili] = useState<BiliUser | null | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    let alive = true
    biliApi
      .me('tv')
      .then((r) => alive && setBili(r.login ? r.user || null : null))
      .catch(() => alive && setBili(null))
    return () => {
      alive = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  if (!st.user) {
    return (
      <>
        <button
          onClick={() => setAuth(true)}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gold-500 px-3 text-[13.5px] font-semibold text-ink-950 transition hover:brightness-110 sm:px-4"
        >
          <LogIn size={16} />
          <span className="hidden sm:inline">Đăng nhập</span>
        </button>
        {auth && <AuthModal onClose={() => setAuth(false)} />}
      </>
    )
  }

  const avatar = profile.avatar || defaultAvatar(st.user)
  const go = (to: AccountNav) => {
    setOpen(false)
    onNav(to)
  }
  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13.5px] text-chalk-200 transition hover:bg-white/[0.07] hover:text-chalk-100'
  return (
    <div ref={box} className="relative shrink-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Tài khoản"
        aria-expanded={open}
        className="flex items-center gap-1 rounded-full p-0.5 pr-1.5 transition hover:bg-white/[0.07]"
      >
        <Avatar id={avatar} size={36} />
        <ChevronDown size={14} className={`hidden text-chalk-400 transition sm:block ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[250px] rounded-2xl border border-white/[0.08] bg-ink-900 p-1.5 shadow-2xl">
          <div className="flex items-center gap-3 px-3 pb-3 pt-2">
            <Avatar id={avatar} size={42} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-chalk-100">{st.user}</p>
              <p className="flex items-center gap-1 text-[11.5px] text-chalk-400">
                {canEdit ? (
                  <span className="flex items-center gap-1 text-gold-400">
                    <ShieldCheck size={12} /> Quản trị
                  </span>
                ) : st.state === 'syncing' ? (
                  'Đang đồng bộ…'
                ) : st.state === 'error' ? (
                  'Lỗi đồng bộ'
                ) : (
                  'Đã đồng bộ'
                )}
              </p>
            </div>
          </div>
          <div className="border-t border-white/[0.06] py-1">
            <button className={item} onClick={() => go('fav')}>
              <Heart size={16} className="text-chalk-400" /> Kênh yêu thích
            </button>
            <button className={item} onClick={() => go('recent')}>
              <History size={16} className="text-chalk-400" /> Kênh đã xem
            </button>
            <button className={item} onClick={() => go('continue')}>
              <Clock size={16} className="text-chalk-400" /> Video đang xem
            </button>
            <button className={item} onClick={() => go('following')}>
              <Users size={16} className="text-chalk-400" /> Kênh đang theo dõi
            </button>
          </div>
          <div className="border-t border-white/[0.06] py-1">
            <button className={item} onClick={() => go('bili')}>
              {bili?.face ? (
                <img src={bili.face} alt="" referrerPolicy="no-referrer" className="h-5 w-5 shrink-0 rounded-full object-cover" />
              ) : (
                <TvMinimalPlay size={16} className="shrink-0 text-chalk-400" />
              )}
              <span className="min-w-0 leading-tight">
                <span className="block">Tài khoản Bilibili</span>
                <span className={`block truncate text-[11.5px] ${bili ? 'text-jade-500' : 'text-chalk-500'}`}>
                  {bili === undefined ? 'Đang kiểm tra…' : bili ? bili.name : 'Chưa đăng nhập'}
                </span>
              </span>
            </button>
          </div>
          <div className="border-t border-white/[0.06] py-1">
            <button
              className={item}
              onClick={() => {
                setOpen(false)
                setPick(true)
              }}
            >
              <Smile size={16} className="text-chalk-400" /> Đổi ảnh đại diện
            </button>
            <button className={item} onClick={() => void syncNow()} disabled={st.state === 'syncing'}>
              {st.state === 'syncing' ? <Loader2 size={16} className="animate-spin text-chalk-400" /> : <RefreshCw size={16} className="text-chalk-400" />} Đồng bộ ngay
            </button>
            {!isStandalone() && (
              <button className={item} onClick={() => go('settings')}>
                <Smartphone size={16} className="text-chalk-400" /> Cài app lên điện thoại
              </button>
            )}
            <button className={item} onClick={() => go('settings')}>
              <Settings2 size={16} className="text-chalk-400" /> Cài đặt
            </button>
          </div>
          <div className="border-t border-white/[0.06] pt-1">
            <button
              className={`${item} text-red-300 hover:text-red-200`}
              onClick={() => {
                setOpen(false)
                void signOut()
              }}
            >
              <LogOut size={16} /> Đăng xuất
            </button>
          </div>
        </div>
      )}
      {pick && <AvatarPicker current={avatar} onClose={() => setPick(false)} />}
    </div>
  )
}
