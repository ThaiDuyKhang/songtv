'use strict'
/**
 * Phim ngắn PineDrama — chỉ dùng danh mục tự cào từ API công khai của app (lib/pdtt.js):
 *   /pd/list?tab=new|free|top&cursor=   danh sách
 *   /pd/search?q=                       tìm trong danh mục
 *   /pd/detail?id=                      chi tiết + các tập đang có link miễn phí
 *   /pd/play?id=&ep=                    302 thẳng tới mp4 trên CDN TikTok (tập miễn phí)
 *   /pd/status                          tình trạng danh mục
 */
const pdtt = require('./pdtt')

class PdError extends Error {
  constructor(message, status = 500) {
    super(message)
    this.status = status
  }
}

const cleanId = (v) => String(v || '').replace(/\D+/g, '')

function list(q) {
  const tab = ['new', 'free', 'top'].includes(q.tab) ? q.tab : 'new'
  return pdtt.list(tab, Number(q.cursor) || 1)
}

function search(q) {
  const query = String(q.q || '').trim()
  if (!query) throw new PdError('Thiếu từ khoá', 400)
  const page = Number(q.page) || 1
  const all = pdtt.search(query, 200)
  const items = all.slice((page - 1) * 30, page * 30)
  return { items, page: page + 1, hasMore: page * 30 < all.length }
}

function detail(q) {
  const id = cleanId(q.id)
  if (!id) throw new PdError('Thiếu id phim', 400)
  const d = pdtt.get(id)
  if (!d) throw new PdError('Không tìm thấy phim này trong danh mục', 404)
  return d
}

function play(req, res, q, setCors) {
  const id = cleanId(q.id)
  const ep = Math.max(1, Number(q.ep) || 1)
  if (!id) throw new PdError('Thiếu id phim', 400)
  const url = pdtt.freeEpisode(id, ep)
  if (!url) throw new PdError('Tập này chưa có link xem miễn phí — thử lại sau vài giờ', 404)
  setCors(res)
  res.writeHead(302, { Location: url, 'Cache-Control': 'no-store' })
  res.end()
}

/** Cầu nối gọi: trả true nếu đã xử lý. */
async function handle(req, res, pathName, query, { sendJSON, setCors }) {
  if (!pathName.startsWith('/pd/')) return false
  try {
    const p = pathName.slice(4)
    if (require('./site').get().pineDrama === '0') throw new PdError('Quản trị đã tắt Phim ngắn PineDrama', 403)
    if (p === 'list') sendJSON(res, 200, { code: 0, data: list(query) })
    else if (p === 'search') sendJSON(res, 200, { code: 0, data: search(query) })
    else if (p === 'detail') sendJSON(res, 200, { code: 0, data: detail(query) })
    else if (p === 'play') play(req, res, query, setCors)
    else if (p === 'status') sendJSON(res, 200, { code: 0, data: { catalog: pdtt.status() } })
    else if (p === 'crawl') {
      // cào tay: chạy nền rồi trả trạng thái ngay, không để request treo 3 phút
      pdtt.trigger((m) => console.log('[pd]', m)).catch((e) => console.error('[pd]', e.message))
      sendJSON(res, 200, { code: 0, data: { started: true, catalog: pdtt.status() } })
    }
    else sendJSON(res, 404, { code: -404, message: 'Không có' })
  } catch (e) {
    if (res.headersSent) res.destroy()
    else sendJSON(res, e.status || 500, { code: -1, message: e.message })
  }
  return true
}

module.exports = { handle }
