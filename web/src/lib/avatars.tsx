/** Bộ ảnh đại diện hoạt hình đơn giản (tự vẽ SVG, không tải ảnh ngoài). */
import type { ReactElement } from 'react'

type Def = { id: string; name: string; bg: string; draw: () => ReactElement }

const eyes = (y = 30, dx = 9, r = 3.2, c = '#1b1b24') => (
  <>
    <circle cx={32 - dx} cy={y} r={r} fill={c} />
    <circle cx={32 + dx} cy={y} r={r} fill={c} />
    <circle cx={32 - dx + 1.1} cy={y - 1.1} r={r * 0.32} fill="#fff" />
    <circle cx={32 + dx + 1.1} cy={y - 1.1} r={r * 0.32} fill="#fff" />
  </>
)
const cheeks = (y = 37, c = '#ff8fa3') => (
  <>
    <ellipse cx="19" cy={y} rx="3.6" ry="2.2" fill={c} opacity=".55" />
    <ellipse cx="45" cy={y} rx="3.6" ry="2.2" fill={c} opacity=".55" />
  </>
)
const smile = (y = 39, c = '#1b1b24') => <path d={`M28 ${y} q4 4 8 0`} stroke={c} strokeWidth="2" fill="none" strokeLinecap="round" />

export const AVATARS: Def[] = [
  {
    id: 'cat',
    name: 'Mèo',
    bg: '#ffd8a8',
    draw: () => (
      <>
        <path d="M14 26 L17 9 L28 19 Z M50 26 L47 9 L36 19 Z" fill="#f59f42" />
        <path d="M17 14 L19 21 L24 18 Z M47 14 L45 21 L40 18 Z" fill="#ffc9a3" />
        <ellipse cx="32" cy="34" rx="20" ry="17" fill="#f59f42" />
        <ellipse cx="32" cy="40" rx="9" ry="6.5" fill="#ffe8cc" />
        {eyes(31)}
        <path d="M30 36 h4 l-2 2.4 z" fill="#e8590c" />
        <path d="M32 38.5 q-2 3 -4.5 1.5 M32 38.5 q2 3 4.5 1.5" stroke="#1b1b24" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <path d="M13 36 h8 M13 40 l8 -1.5 M51 36 h-8 M51 40 l-8 -1.5" stroke="#a4561b" strokeWidth="1.2" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'dog',
    name: 'Cún',
    bg: '#c5f6fa',
    draw: () => (
      <>
        <ellipse cx="32" cy="34" rx="18" ry="17" fill="#d9a066" />
        <path d="M14 20 q-6 2 -4 18 q2 6 8 2 q2 -12 2 -18 z M50 20 q6 2 4 18 q-2 6 -8 2 q-2 -12 -2 -18 z" fill="#8b5a2b" />
        <ellipse cx="32" cy="41" rx="10" ry="7" fill="#f3d9b1" />
        {eyes(31)}
        <ellipse cx="32" cy="37.5" rx="3.6" ry="2.6" fill="#1b1b24" />
        <path d="M32 40 v2 M28.5 42.5 q3.5 3 7 0" stroke="#1b1b24" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M30 44 q2 4 4 0 z" fill="#ff6b81" />
      </>
    ),
  },
  {
    id: 'bear',
    name: 'Gấu',
    bg: '#ffec99',
    draw: () => (
      <>
        <circle cx="16" cy="18" r="7" fill="#a0673b" />
        <circle cx="48" cy="18" r="7" fill="#a0673b" />
        <circle cx="16" cy="18" r="3.5" fill="#d9a066" />
        <circle cx="48" cy="18" r="3.5" fill="#d9a066" />
        <circle cx="32" cy="34" r="19" fill="#a0673b" />
        <ellipse cx="32" cy="40" rx="9" ry="7" fill="#e8c39e" />
        {eyes(30)}
        <ellipse cx="32" cy="37" rx="3.4" ry="2.4" fill="#1b1b24" />
        {smile(41)}
      </>
    ),
  },
  {
    id: 'panda',
    name: 'Gấu trúc',
    bg: '#d3f9d8',
    draw: () => (
      <>
        <circle cx="16" cy="17" r="7" fill="#25262b" />
        <circle cx="48" cy="17" r="7" fill="#25262b" />
        <circle cx="32" cy="34" r="19" fill="#fff" />
        <ellipse cx="23" cy="31" rx="5.5" ry="7" transform="rotate(-25 23 31)" fill="#25262b" />
        <ellipse cx="41" cy="31" rx="5.5" ry="7" transform="rotate(25 41 31)" fill="#25262b" />
        {eyes(31, 9, 2.4, '#fff')}
        <ellipse cx="32" cy="38" rx="3" ry="2.2" fill="#25262b" />
        {smile(41)}
        {cheeks(39)}
      </>
    ),
  },
  {
    id: 'fox',
    name: 'Cáo',
    bg: '#e5dbff',
    draw: () => (
      <>
        <path d="M13 28 L16 8 L28 20 Z M51 28 L48 8 L36 20 Z" fill="#ff7a1a" />
        <path d="M16 13 L18 21 L24 18 Z M48 13 L46 21 L40 18 Z" fill="#25262b" />
        <path d="M12 26 Q32 10 52 26 Q50 46 32 54 Q14 46 12 26 Z" fill="#ff7a1a" />
        <path d="M14 30 Q24 34 32 54 Q40 34 50 30 Q44 44 32 54 Q20 44 14 30 Z" fill="#fff4e6" />
        {eyes(30)}
        <ellipse cx="32" cy="45" rx="3" ry="2.2" fill="#1b1b24" />
      </>
    ),
  },
  {
    id: 'rabbit',
    name: 'Thỏ',
    bg: '#ffdeeb',
    draw: () => (
      <>
        <ellipse cx="23" cy="14" rx="5" ry="13" fill="#f8f9fa" />
        <ellipse cx="41" cy="14" rx="5" ry="13" fill="#f8f9fa" />
        <ellipse cx="23" cy="14" rx="2.4" ry="9" fill="#ffb3c6" />
        <ellipse cx="41" cy="14" rx="2.4" ry="9" fill="#ffb3c6" />
        <circle cx="32" cy="37" r="17" fill="#f8f9fa" />
        {eyes(34)}
        <path d="M30 39.5 h4 l-2 2 z" fill="#ff6b81" />
        <path d="M32 41.5 q-2 2.6 -4 1 M32 41.5 q2 2.6 4 1" stroke="#1b1b24" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        {cheeks(41)}
      </>
    ),
  },
  {
    id: 'frog',
    name: 'Ếch',
    bg: '#fff3bf',
    draw: () => (
      <>
        <circle cx="21" cy="20" r="8" fill="#51cf66" />
        <circle cx="43" cy="20" r="8" fill="#51cf66" />
        <circle cx="21" cy="20" r="5" fill="#fff" />
        <circle cx="43" cy="20" r="5" fill="#fff" />
        <circle cx="22" cy="21" r="2.8" fill="#1b1b24" />
        <circle cx="42" cy="21" r="2.8" fill="#1b1b24" />
        <ellipse cx="32" cy="38" rx="21" ry="15" fill="#51cf66" />
        <path d="M20 40 q12 9 24 0" stroke="#1b1b24" strokeWidth="2" fill="none" strokeLinecap="round" />
        {cheeks(37)}
        <circle cx="29" cy="32" r="1" fill="#2b8a3e" />
        <circle cx="35" cy="32" r="1" fill="#2b8a3e" />
      </>
    ),
  },
  {
    id: 'penguin',
    name: 'Cánh cụt',
    bg: '#a5d8ff',
    draw: () => (
      <>
        <circle cx="32" cy="34" r="20" fill="#25262b" />
        <path d="M32 22 Q18 22 18 36 Q18 50 32 51 Q46 50 46 36 Q46 22 32 22 Z" fill="#f8f9fa" />
        <path d="M32 22 q-3 4 -6 4 q3 2 6 2 q3 0 6 -2 q-3 0 -6 -4z" fill="#25262b" />
        {eyes(33)}
        <path d="M27.5 38 L32 42.5 L36.5 38 Z" fill="#fab005" />
        {cheeks(40)}
      </>
    ),
  },
  {
    id: 'tiger',
    name: 'Hổ',
    bg: '#d0ebff',
    draw: () => (
      <>
        <circle cx="16" cy="18" r="6.5" fill="#fd7e14" />
        <circle cx="48" cy="18" r="6.5" fill="#fd7e14" />
        <circle cx="16" cy="18" r="3" fill="#fff4e6" />
        <circle cx="48" cy="18" r="3" fill="#fff4e6" />
        <circle cx="32" cy="34" r="19" fill="#fd7e14" />
        <path d="M32 15 v6 M26 16 l1.5 5 M38 16 l-1.5 5 M13.5 31 h6 M14 37 l5.5 -1 M50.5 31 h-6 M50 37 l-5.5 -1" stroke="#25262b" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="32" cy="41" rx="10" ry="7.5" fill="#fff4e6" />
        {eyes(30)}
        <path d="M29 37 h6 l-3 3 z" fill="#25262b" />
        <path d="M32 40 q-2.5 3 -5 1.5 M32 40 q2.5 3 5 1.5" stroke="#25262b" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'koala',
    name: 'Koala',
    bg: '#fff0f6',
    draw: () => (
      <>
        <circle cx="14" cy="24" r="10" fill="#adb5bd" />
        <circle cx="50" cy="24" r="10" fill="#adb5bd" />
        <circle cx="14" cy="24" r="5.5" fill="#f1f3f5" />
        <circle cx="50" cy="24" r="5.5" fill="#f1f3f5" />
        <circle cx="32" cy="35" r="17" fill="#adb5bd" />
        {eyes(31, 8)}
        <ellipse cx="32" cy="39" rx="4.6" ry="6" fill="#343a40" />
        {smile(46)}
      </>
    ),
  },
  {
    id: 'pig',
    name: 'Heo',
    bg: '#e6fcf5',
    draw: () => (
      <>
        <path d="M14 22 L16 11 L25 17 Z M50 22 L48 11 L39 17 Z" fill="#f783ac" />
        <circle cx="32" cy="34" r="19" fill="#faa2c1" />
        {eyes(29)}
        <ellipse cx="32" cy="39" rx="8" ry="6" fill="#f783ac" />
        <ellipse cx="29" cy="39" rx="1.6" ry="2.2" fill="#a61e4d" />
        <ellipse cx="35" cy="39" rx="1.6" ry="2.2" fill="#a61e4d" />
        {cheeks(37, '#e64980')}
      </>
    ),
  },
  {
    id: 'owl',
    name: 'Cú',
    bg: '#fff9db',
    draw: () => (
      <>
        <path d="M15 20 L18 10 L26 17 Z M49 20 L46 10 L38 17 Z" fill="#7950f2" />
        <ellipse cx="32" cy="35" rx="19" ry="18" fill="#7950f2" />
        <circle cx="24" cy="31" r="8" fill="#fff" />
        <circle cx="40" cy="31" r="8" fill="#fff" />
        <circle cx="24" cy="31" r="3.8" fill="#1b1b24" />
        <circle cx="40" cy="31" r="3.8" fill="#1b1b24" />
        <circle cx="25.2" cy="29.8" r="1.2" fill="#fff" />
        <circle cx="41.2" cy="29.8" r="1.2" fill="#fff" />
        <path d="M29 38 L32 43 L35 38 Z" fill="#fab005" />
        <path d="M24 46 q2 -2 4 0 q2 -2 4 0 q2 -2 4 0 q2 -2 4 0" stroke="#b197fc" strokeWidth="1.6" fill="none" />
      </>
    ),
  },
]

/** Ảnh mặc định theo tên đăng nhập (ổn định, không cần chọn). */
export function defaultAvatar(user: string): string {
  let h = 0
  for (const c of user) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return AVATARS[h % AVATARS.length].id
}

