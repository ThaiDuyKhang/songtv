/**
 * Nắm kéo bằng chuột cho mọi hàng trượt ngang (overflow-x auto/scroll) — cảm ứng và bàn di chuột đã cuộn sẵn.
 * Gắn một lần ở main.tsx, tự áp dụng cho hàng tạo sau. Kéo quá 6px thì bỏ cú nhấp ngay sau đó (không mở nhầm video),
 * thả tay thì trôi tiếp theo đà.
 */
function scroller(t: EventTarget | null): HTMLElement | null {
  let el = t instanceof Element ? (t as HTMLElement) : null
  while (el && el !== document.body) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const o = getComputedStyle(el).overflowX
      if (o === 'auto' || o === 'scroll') return el
    }
    el = el.parentElement
  }
  return null
}

export function installDragScroll() {
  let el: HTMLElement | null = null
  let startX = 0
  let startLeft = 0
  let moved = false
  let lastX = 0
  let lastT = 0
  let v = 0
  let snap = ''
  let raf = 0

  const end = () => {
    if (!el) return
    const box = el
    el = null
    document.documentElement.classList.remove('drag-scrolling')
    if (!moved) return
    // trôi theo đà rồi trả lại snap
    let vel = v
    const step = () => {
      vel *= 0.92
      if (Math.abs(vel) < 0.05) {
        box.style.scrollSnapType = snap
        return
      }
      box.scrollLeft -= vel * 16
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }

  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    if ((e.target as Element).closest?.('input, textarea, select, [contenteditable], video, [data-no-drag]')) return
    const s = scroller(e.target)
    if (!s) return
    cancelAnimationFrame(raf)
    el = s
    startX = lastX = e.clientX
    startLeft = s.scrollLeft
    lastT = performance.now()
    moved = false
    v = 0
    snap = s.style.scrollSnapType
  })

  window.addEventListener('pointermove', (e) => {
    if (!el) return
    const dx = e.clientX - startX
    if (!moved && Math.abs(dx) > 6) {
      moved = true
      el.style.scrollSnapType = 'none'
      document.documentElement.classList.add('drag-scrolling')
    }
    if (!moved) return
    el.scrollLeft = startLeft - dx
    const now = performance.now()
    const dt = Math.max(1, now - lastT)
    v = 0.8 * ((e.clientX - lastX) / dt) + 0.2 * v
    lastX = e.clientX
    lastT = now
  })

  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
  window.addEventListener('blur', end)

  // vừa kéo xong thì nuốt cú nhấp (khỏi mở video / kênh)
  window.addEventListener(
    'click',
    (e) => {
      if (moved) {
        e.preventDefault()
        e.stopPropagation()
        moved = false
      }
    },
    true,
  )
  // ảnh, link không bị trình duyệt kéo ra ngoài
  window.addEventListener('dragstart', (e) => {
    if (scroller(e.target)) e.preventDefault()
  })
}
