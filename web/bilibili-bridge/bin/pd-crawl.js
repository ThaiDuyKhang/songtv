#!/usr/bin/env node
'use strict'
/**
 * Cào danh mục PineDrama bằng tay (không cần bật cầu nối).
 *
 *   node bin/pd-crawl.js                     # cào danh mục
 *   node bin/pd-crawl.js --status            # xem trạng thái hiện tại
 *   DATA_DIR=/path/data node bin/pd-crawl.js # đổi thư mục dữ liệu (mặc định ../data)
 *
 * Log in ra màn hình để biết vì sao danh mục trống.
 */
const pd = require('../lib/pdtt')

const tag = () => new Date().toISOString().slice(11, 19)
const log = (m) => console.log(`[${tag()}] ${m}`)

async function main() {
  if (process.argv.includes('--status')) {
    console.log(JSON.stringify(pd.status(), null, 2))
    return
  }
  log(`bắt đầu cào · DATA_DIR=${process.env.DATA_DIR || '(mặc định)'}`)
  const r = await pd.crawl(log)
  log('kết quả: ' + JSON.stringify(r))
  console.log(JSON.stringify(pd.status(), null, 2))
}

main().catch((e) => {
  console.error('[lỗi]', e && e.stack ? e.stack : e)
  process.exitCode = 1
})
