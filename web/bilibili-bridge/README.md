# bilibili-bridge

Cầu nối nhỏ (Node ≥ 18, **không cần cài gói nào**) để web SóngTV dùng được Bilibili:
tìm và xem video **bilibili.tv** và **bilibili.com**, đăng nhập tài khoản, xem kênh đang theo dõi, xem live.

**Hướng dẫn cài đặt đầy đủ (VPS aaPanel, PM2, HTTPS, Cloudflare): xem `README.md` ở thư mục gốc của repo.**

## Vì sao cần

- API Bilibili không gửi header CORS → trình duyệt chặn web ở tên miền khác gọi thẳng.
- CDN video của Bilibili đòi Referer của Bilibili → thẻ `<video>` trên web khác bị từ chối.
- Tìm kiếm / luồng phát bilibili.com phải ký WBI + có cookie `buvid3`.
- Video Bilibili là DASH (hình và tiếng tách riêng) → cần dựng file MPD cho trình phát.

Cầu nối làm hết các việc đó.

## Chạy nhanh

```bash
node server.js                          # cổng 8899
PORT=9000 node server.js                # đổi cổng
pm2 start ecosystem.config.cjs          # chạy nền (sửa biến trong file trước)
curl http://127.0.0.1:8899/health
```

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8899` | Cổng |
| `DATA_DIR` | `./data` | Nơi lưu phiên đăng nhập (`sessions.json`, quyền 600, có cookie — đừng chia sẻ) |
| `ALLOW_ORIGINS` | trống = tất cả | Web được phép gọi, ví dụ `https://songtv.tenmien.com,https://songtv.ten.workers.dev` |
| `TIMEOUT_MS` | `12000` | Thời gian chờ mỗi request tới Bilibili |

Đặt sau nginx thì **tắt đệm** cho luồng video: `proxy_buffering off; proxy_read_timeout 300s;`
(mẫu đầy đủ trong README gốc). Gắn sau tiền tố `/api`, `/bili` hoặc `/bridge` đều được — cầu nối tự cắt tiền tố.

Nếu tên miền ở Cloudflare: để **DNS only (đám mây xám)** cho tên miền của cầu nối, vì nó chuyển cả luồng video.

## API

Mọi phản hồi JSON có dạng `{ "code": 0, "data": … }`; lỗi: `{ "code": <số>, "message": "…" }` kèm HTTP 4xx/5xx
(401 = cần đăng nhập, 429 = Bilibili tạm chặn, 451 = chặn khu vực).

Phiên đăng nhập: trình duyệt tự tạo mã ngẫu nhiên 32 ký tự hex, gửi qua header `X-Bili-Sid` (hoặc `?sid=`).

### `/tv/…` — bilibili.tv · `/cn/…` — bilibili.com

| Đường dẫn | Tham số | Trả về |
|---|---|---|
| `GET /{site}/home` | `pn` | Video gợi ý (tv) / thịnh hành (cn) |
| `GET /{site}/search` | `q`, `pn` | `items` (video), `channels` (kênh), `hasMore` |
| `GET /tv/video` | `aid` — hoặc `season` (+`ep`) cho phim | Chi tiết + danh sách tập `parts` |
| `GET /cn/video` | `id` (`BV…` / `av…`), `p` | Chi tiết + danh sách phần `parts` (id = cid) |
| `GET /tv/play` | `aid` hoặc `ep` | Luồng phát đã chuẩn hoá: `video[]`, `audio[]`, `locked[]`, `duration` |
| `GET /cn/play` | `id`, `cid`, `mp4=1` (tuỳ chọn) | Như trên; `mp4=1` trả luồng MP4 dự phòng |
| `GET /{site}/mpd` | như `play`, thêm `proxy=0` để link thẳng CDN | File DASH MPD cho dash.js |
| `GET /{site}/stream` | `u` = link CDN mã hoá base64url | Chuyển tiếp file video/ảnh (giữ `Range`), chỉ tên miền CDN Bilibili |
| `GET /{site}/me` | `check=1` để hỏi lại Bilibili | `{ login, user }` |
| `GET /{site}/login/qr` | | `{ url, key }` — vẽ `url` thành mã QR |
| `GET /{site}/login/poll` | `key` | `status`: `waiting` / `scanned` / `expired` / `ok` / `error` |
| `POST /{site}/login/cookie` | JSON `{ "cookie": "SESSDATA=…" }` | Đăng nhập bằng cookie |
| `POST /{site}/logout` | | Xoá phiên |
| `GET /{site}/following` | `cursor` | Kênh đang theo dõi (cần đăng nhập) |
| `GET /{site}/channel` | `mid`, `pn` | Video của 1 kênh, `info` (trang 1) |
| `GET /cn/favs` | | Thư mục yêu thích |
| `GET /cn/fav` | `id`, `pn` | Video trong 1 thư mục |
| `GET /cn/later` | | Danh sách xem sau |

`/tv/*` nhận thêm `lang` (mặc định `vi_VN`, ví dụ `en_US`).

### Khác

| Đường dẫn | |
|---|---|
| `GET /resolve?url=` | Mở link rút gọn `b23.tv`, `bili.im`… → link đầy đủ |
| `GET /health` | Kiểm tra sống |
| `GET /room/v1/room/get_user_recommend`, `/room/v1/room/get_info`, `/xlive/web-room/v2/index/getRoomPlayInfo`… | Live: chuyển nguyên JSON của `api.live.bilibili.com` (danh sách được phép ở mảng `ALLOW` trong `server.js`) |

## Cấu trúc

```
server.js      định tuyến, CORS, live, /resolve
lib/http.js    gọi Bilibili (giải nén, cookie)
lib/tv.js      bilibili.tv  (api.bilibili.tv/intl/gateway, đăng nhập QR passport.bilibili.tv)
lib/cn.js      bilibili.com (ký WBI, buvid3, đăng nhập QR passport.bilibili.com)
lib/media.js   dò init/sidx trong MP4, dựng MPD, chuyển tiếp luồng
lib/session.js lưu phiên theo mã trình duyệt
```

## Giới hạn thật

- Bilibili chặn một số video theo khu vực; request đi từ IP của VPS.
- Gọi dồn dập sẽ bị chặn tạm (bilibili.com mã -352/-412).
- Link luồng phát có hạn vài giờ — mỗi lần mở video cầu nối lấy link mới, đừng lưu lại.
- Cầu nối chỉ phục vụ xem cá nhân, không phải API chính thức của Bilibili; Bilibili đổi API thì cần cập nhật.
