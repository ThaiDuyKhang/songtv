# bilibili-bridge — cầu nối của AnTV

Server Node ≥ 18, **không cần cài gói nào** (`node server.js`). Chạy trên VPS, phục vụ web và app AnTV:

- **Bilibili**: tìm và xem video bilibili.tv / bilibili.com, đăng nhập, kênh theo dõi, live.
- **Tài khoản AnTV**: đăng ký, đăng nhập, đồng bộ dữ liệu giữa các thiết bị, tài khoản quản trị.
- **Cấu hình web**: thương hiệu, SEO, hero, nội dung — web (`worker.js`) và app đều đọc từ đây.
- **Cập nhật app Android**: đọc GitHub Releases, chuyển tiếp file APK.
- **Phim ngắn PineDrama**: tự cào danh mục từ API công khai của app, phát tập miễn phí.

Hướng dẫn cài đặt, deploy, quản trị: **`README.md` ở thư mục gốc của repo**.

## Vì sao cần

- API Bilibili không gửi CORS → trình duyệt chặn web ở tên miền khác gọi thẳng.
- CDN video Bilibili đòi Referer của Bilibili → thẻ `<video>` trên web khác bị từ chối.
- bilibili.com phải ký WBI + có cookie `buvid3`; video là DASH (hình, tiếng riêng) → cần dựng MPD.
- Tài khoản, cấu hình, cập nhật app cần một nơi lưu chung cho mọi thiết bị.

## Chạy

```bash
node server.js                          # cổng 8899
PORT=9000 node server.js                # đổi cổng
PDTT_OFF=1 node server.js               # không tự cào phim ngắn (khi chạy thử)
pm2 start ecosystem.config.cjs          # chạy nền bằng PM2 (nếu không dùng Node project của aaPanel)
node bin/pd-crawl.js                    # cào phim ngắn bằng tay, in log
node bin/pd-crawl.js --status           # xem trạng thái phim ngắn
```

Chỉ chạy **một** bản (Node project của aaPanel *hoặc* PM2). Đặt sau nginx thì tắt đệm và cache:
`proxy_buffering off; proxy_cache off; proxy_read_timeout 300s;` (mẫu đầy đủ ở README gốc).
Gắn sau tiền tố `/api`, `/bili` hoặc `/bridge` đều được — cầu nối tự cắt tiền tố.

## Cấu hình

| Biến | File thay thế trong `data/` | Mặc định | Ý nghĩa |
|---|---|---|---|
| `PORT` | | `8899` | Cổng |
| `DATA_DIR` | | `./data` | Thư mục dữ liệu |
| `ALLOW_ORIGINS` | | trống = tất cả | Web được phép gọi, cách nhau dấu phẩy |
| `TIMEOUT_MS` | | `12000` | Thời gian chờ mỗi request tới Bilibili |
| `SITE_ADMINS` | `site_admins` | — | Tài khoản AnTV được sửa thương hiệu / cấu hình |
| `GITHUB_TOKEN` | `github_token` | — | Token fine-grained *Contents: Read-only* để đọc Releases của repo private |
| `GITHUB_REPO` | | `ThaiDuyKhang/songtv` | Repo lấy APK |
| `PDTT_OFF` | | `0` | `1` = tắt tự cào phim ngắn |
| `PDTT_DELAY` | | `3000` | Chờ (ms) sau khởi động rồi kiểm tra lượt cào đầu |
| `PDTT_HOST` | | `https://api-normal.tiktokv.com` | Máy chủ API PineDrama |

File trong `data/` được đọc lại mỗi lần dùng, sửa không cần khởi động lại.

## Dữ liệu (`data/`, không lên git)

| File | Nội dung |
|---|---|
| `sessions.json` | Phiên Bilibili theo mã trình duyệt (cookie, quyền 600) |
| `accounts/users.json` | Tài khoản AnTV: `{ id, salt, hash }` — mật khẩu băm scrypt |
| `accounts/tokens.json` | Mã đăng nhập AnTV → tài khoản |
| `accounts/<id>.json` | Dữ liệu đồng bộ `{ key: { v, t } }` |
| `site.json`, `site-files/` | Cấu hình thương hiệu / hero / nội dung, ảnh tải lên |
| `tv-cache.json` | Đệm API Bilibili dùng chung |
| `pd-catalog.json`, `pd-state.json`, `pd-catalog.lock` | Danh mục phim ngắn, trạng thái cào, khoá cào |

Các file ghi theo kiểu "đọc lại → gộp → ghi file tạm → đổi tên", nên lúc deploy có 2 tiến trình chạy cùng lúc
cũng không mất dữ liệu.

## API

JSON trả về dạng `{ "code": 0, "data": … }`; lỗi `{ "code": <số>, "message": "…" }` kèm HTTP 4xx/5xx
(401 = cần đăng nhập, 403 = không có quyền / quản trị đã tắt, 429 = Bilibili tạm chặn, 451 = chặn khu vực).

### Chung

| Đường dẫn | |
|---|---|
| `GET /health` | Kiểm tra sống, danh sách tính năng |
| `GET /resolve?url=` | Mở link rút gọn `b23.tv`, `bili.im`… |
| `GET /room/v1/…`, `/xlive/…` | Live Bilibili: chuyển nguyên JSON (danh sách được phép ở `ALLOW` trong `server.js`) |

### Bilibili — `/tv/…` (bilibili.tv) · `/cn/…` (bilibili.com)

Phiên Bilibili: trình duyệt/app tự tạo mã ngẫu nhiên 32 ký tự hex, gửi qua header `X-Bili-Sid` (hoặc `?sid=`).

| Đường dẫn | Tham số | Trả về |
|---|---|---|
| `GET /tv/home` | | Các hàng trang Khám phá (theo cấu hình `biliRows`) |
| `GET /tv/row` | `key`, `pn` | Một hàng: `recommend`, `timeline`, `kw:<từ khoá>` |
| `GET /tv/feed` | `mids`, `refresh=1` | Video mới của các kênh đang theo dõi (đệm 30 phút) |
| `GET /{site}/search` | `q`, `pn` | `items`, `channels`, `hasMore` (403 nếu quản trị tắt tìm kiếm) |
| `GET /tv/video` | `aid` — hoặc `season` (+`ep`) | Chi tiết + `parts` |
| `GET /cn/video` | `id` (`BV…`/`av…`), `p` | Chi tiết + `parts` |
| `GET /{site}/play` | `aid`/`ep` (tv), `id`+`cid` (cn) | `video[]`, `audio[]`, `locked[]`, `duration` |
| `GET /{site}/mpd` | như `play` | File DASH MPD |
| `GET /{site}/stream` | `u` (base64url) | Chuyển tiếp video/ảnh CDN Bilibili, giữ `Range` |
| `GET /{site}/diag` | `aid` (tuỳ chọn) | Chẩn đoán: đăng nhập, trang chủ, luồng phát, tốc độ CDN |
| `GET /{site}/me` | `check=1` | `{ login, user }` |
| `GET /{site}/login/qr`, `/login/poll` | `key` | Đăng nhập QR |
| `POST /{site}/login/cookie` | `{ "cookie": "SESSDATA=…" }` | Đăng nhập bằng cookie |
| `POST /{site}/logout` | | Xoá phiên |
| `GET /{site}/following` | `cursor` | Kênh đang theo dõi |
| `GET /{site}/channel` | `mid`, `pn` | Video của 1 kênh |
| `GET /cn/favs`, `/cn/fav`, `/cn/later` | | Thư mục yêu thích, xem sau (bilibili.com) |

Chống bị chặn (412): kết quả API bilibili.tv được đệm ra đĩa và dùng chung cho mọi người
(tìm kiếm / gợi ý 30 phút, lịch phát 1 giờ, chi tiết 1 ngày, tập 6 giờ, luồng phát 25 phút).
Bị 412 thì trả bản đệm cũ (tới 3 ngày) và tạm nghỉ riêng đường dẫn đó 90 giây.

### Tài khoản AnTV — `/acc/…`

Gửi mã đăng nhập bằng header `Authorization: Bearer <token>`.

| Đường dẫn | Body | |
|---|---|---|
| `POST /acc/register` | `{ username, password }` | Tạo tài khoản, trả token |
| `POST /acc/login` | `{ username, password }` | Đăng nhập, trả token |
| `POST /acc/logout` | | Huỷ token |
| `GET /acc/me` | | `{ username }` |
| `GET /acc/state` | | Toàn bộ dữ liệu đồng bộ |
| `POST /acc/state` | `{ items: { key: { v, t } } }` | Ghi dữ liệu; mục nào `t` mới hơn thì thắng |

Các khoá đồng bộ đang dùng: `fav`, `recent`, `resume`, `follows`, `layout.web`, `profile`, `bfav`, `pdresume`.

### Cấu hình web — `/site…`

| Đường dẫn | |
|---|---|
| `GET /site` | Cấu hình hiện tại + `canEdit` (người gọi có phải quản trị không) |
| `POST /site` | Lưu (chỉ quản trị): một phần hoặc toàn bộ các khoá dưới |
| `POST /site/upload` | Tải ảnh logo / favicon / ảnh chia sẻ (≤ 2 MB, chỉ quản trị) |
| `GET /site/file/<tên>` | Ảnh đã tải lên |

Khoá: `name`, `nameAccent`, `tagline`, `title`, `description`, `keywords`, `siteUrl`, `logo`, `favicon`, `ogImage`,
`themeColor`, `googleVerification`, `bingVerification`, `robots`, `heroMode` (`both`/`tv`/`movies`), `heroFit`
(`cover`/`poster`), `heroZoom`, `heroInterval`, `heroCount`, `biliRows`, `biliSearch`, `pineDrama`.

### Cập nhật app — `/app/…`

| Đường dẫn | |
|---|---|
| `GET /app/latest` | `{ versionName, versionCode, tag, size, notes, published }` — bản có `versionCode` lớn nhất |
| `GET /app/apk?tag=android-v2.16.1` | Tải file APK (chuyển tiếp từ GitHub) |

### Phim ngắn — `/pd/…`

| Đường dẫn | |
|---|---|
| `GET /pd/list?tab=new\|free\|top&cursor=1` | Mới nhất (mã TikTok lớn = mới) / có tập miễn phí / xem nhiều — 30 phim mỗi trang |
| `GET /pd/search?q=&page=` | Tìm trong danh mục (không phân biệt dấu) |
| `GET /pd/detail?id=` | Chi tiết + `freeEps` (các tập đang xem được) |
| `GET /pd/play?id=&ep=` | 302 tới mp4 trên CDN TikTok; 404 nếu tập chưa có link |
| `GET /pd/status` | Danh mục + chẩn đoán (`phase`, `progress`, `error`, `okAt`, `attemptAt`, `feed`) |
| `GET /pd/crawl` | Bắt đầu cào ngay (chạy nền, trả về liền) |

Cách cào (`lib/pdtt.js`): tìm `/aweme/v1/search/drama/` theo danh sách từ khoá (khu vực VN), quét
`/tiktok/md/mini_drama/feed/v1/` 12 lượt để lấy tập miễn phí (đọc protobuf ở `lib/pdproto.js`, mã phim nằm ở
trường 63). Chỉ giữ phim tên tiếng Việt. Cào mỗi 2 giờ, link giữ 5 giờ. Tăng `CRAWL_VER` khi đổi cách cào để
deploy xong tự cào lại. Không dùng token tài khoản, không lấy tập trả phí.

## Cấu trúc

```
server.js          định tuyến, CORS, live, /resolve, /health, /site, /acc, /app, /pd
lib/http.js        gọi Bilibili (giải nén, cookie)
lib/common.js      hàm dùng chung
lib/tv.js          bilibili.tv: trang chủ, hàng, bảng tin theo dõi, tìm kiếm, phát, đăng nhập QR, đệm chống 412
lib/cn.js          bilibili.com: ký WBI, buvid3, đăng nhập QR
lib/media.js       dò init/sidx trong MP4, dựng MPD, chuyển tiếp luồng
lib/session.js     phiên Bilibili theo mã trình duyệt
lib/accounts.js    tài khoản AnTV, đồng bộ, quản trị
lib/site.js        cấu hình thương hiệu / hero / nội dung, ảnh tải lên
lib/app.js         GitHub Releases → /app/latest, /app/apk
lib/pinedrama.js   /pd/*
lib/pdtt.js        cào danh mục PineDrama, lưu trạng thái
lib/pdproto.js     đọc feed protobuf
bin/pd-crawl.js    cào phim ngắn bằng tay
ecosystem.config.cjs  cấu hình PM2
```

## Giới hạn thật

- Bilibili chặn một số video theo khu vực (theo IP của VPS) và tạm chặn khi gọi dồn dập (412 / -352).
- Link luồng phát Bilibili và link mp4 phim ngắn chỉ sống vài giờ — cầu nối tự lấy lại, đừng lưu ra ngoài.
- API công khai của PineDrama chỉ trả ít tập miễn phí mỗi lần; app PineDrama đổi định dạng thì cần sửa `lib/pdproto.js`.
- Cầu nối chỉ phục vụ xem cá nhân, không phải API chính thức của Bilibili hay PineDrama.
