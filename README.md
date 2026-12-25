# AnTV — web + app Android xem truyền hình, Bilibili và phim ngắn

AnTV (repo `songtv`) gồm 3 phần, chạy ở 3 nơi:

| Phần | Thư mục | Là gì | Chạy ở đâu |
|---|---|---|---|
| **Web** | `web/` | React + Vite + Tailwind. ~3.300 kênh truyền hình (22 quốc gia), tab **Bilibili**, mục **Phim ngắn** (PineDrama), tài khoản đồng bộ, cài như app (PWA) | **Cloudflare Workers** (miễn phí) — `https://tv.thaiduykhang.com` |
| **Cầu nối** | `web/bilibili-bridge/` | Server Node không cần thư viện: gọi API Bilibili, chuyển luồng video, tài khoản AnTV, cấu hình thương hiệu, cập nhật app, danh mục phim ngắn | **VPS aaPanel** (Node ≥ 18) — `https://bili.thaiduykhang.com` |
| **App Android** | `android/` | Kotlin + Media3 ExoPlayer. Giao diện điện thoại và giao diện TV (Jetpack Compose) riêng | Điện thoại, TV box, Android TV (Android 5.0+) |

```
 Trình duyệt / app Android
     │ trang web (file tĩnh)                 │ API: Bilibili, tài khoản, phim ngắn, cập nhật app
     ▼                                       ▼
 tv.thaiduykhang.com                    bili.thaiduykhang.com
 Cloudflare Workers                     VPS aaPanel: nginx (https) → node server.js :8899
 (worker.js chèn meta/SEO)                  │              │                 │
                                            ▼              ▼                 ▼
                                    api.bilibili.tv   API công khai     GitHub Releases
                                    bilibili.com      PineDrama/TikTok  (APK mới)
```

Kênh truyền hình chỉ cần web là xem được. **Bilibili, tài khoản, thương hiệu, phim ngắn và cập nhật app đều cần cầu nối.**

---

## Mục lục

1. [Quy trình làm việc hằng ngày](#1-quy-trình-làm-việc-hằng-ngày)
2. [Tính năng](#2-tính-năng)
3. [Chạy thử trên máy tính](#3-chạy-thử-trên-máy-tính)
4. [Cài cầu nối lên VPS (aaPanel)](#4-cài-cầu-nối-lên-vps-aapanel)
5. [Tự cập nhật cầu nối khi push (Git Manager)](#5-tự-cập-nhật-cầu-nối-khi-push-git-manager)
6. [Đưa web lên Cloudflare Workers](#6-đưa-web-lên-cloudflare-workers)
7. [Quản trị: admin, thương hiệu, hero, nội dung](#7-quản-trị-admin-thương-hiệu-hero-nội-dung)
8. [Phim ngắn PineDrama](#8-phim-ngắn-pinedrama)
9. [App Android](#9-app-android)
10. [File dữ liệu trên VPS](#10-file-dữ-liệu-trên-vps)
11. [Chi phí](#11-chi-phí)
12. [Xử lý sự cố](#12-xử-lý-sự-cố)
13. [Bảo mật](#13-bảo-mật)
14. [Tham khảo nhanh](#14-tham-khảo-nhanh)

---

## Danh sách IPTV (.m3u) cho APTV, VLC…

Mỗi lần build, `web/scripts/build_m3u.mjs` tạo danh sách phát từ danh mục kênh. Đây là file tĩnh, không tốn lượt Worker:

| Link | Nội dung |
|---|---|
| `https://tv.thaiduykhang.com/iptv.m3u` | Tất cả kênh (Việt Nam trước), mỗi quốc gia một nhóm |
| `https://tv.thaiduykhang.com/m3u/vn.m3u` | Riêng một quốc gia (mã 2 chữ viết thường: `vn`, `kr`, `jp`, `us`…) |

Bỏ kênh 18+; mỗi kênh lấy luồng đầu tiên. Kênh cần Referer / User-Agent có thêm dòng `#EXTVLCOPT`.
Trong APTV: **Playlists → + → Add playlist from URL**, dán link.

## 1. Quy trình làm việc hằng ngày

Mọi thay đổi đều **push thẳng lên nhánh `main`**, mọi thứ tự cập nhật:

| Thay đổi ở | Tự động làm gì | Mất bao lâu |
|---|---|---|
| `web/` (trừ cầu nối) | Cloudflare Workers build lại và đưa lên `tv.thaiduykhang.com` | 1–2 phút |
| `web/bilibili-bridge/` | Webhook GitHub → Git Manager của aaPanel kéo code, khởi động lại Node project | vài giây |
| `android/` | GitHub Actions build APK, đính vào **Releases** (tag `android-v<phiên bản>`), cài thử trên máy ảo điện thoại + TV, ghi kết quả thành bình luận trên commit | 5–8 phút |

Quy ước: **mỗi thay đổi đều cập nhật cả web, app điện thoại và app TV**, và mỗi lần đổi code app phải nâng
phiên bản trong `android/version.properties` rồi xuất APK mới. App tự báo có bản mới (mục 9).

Sau khi deploy, người dùng chỉ cần tải lại trang (Ctrl+F5). App web dạng PWA tự lấy bản mới ở lần mở sau.

---

## 2. Tính năng

**Chung (web + app điện thoại + app TV)**

- **Truyền hình**: ~3.300 kênh công khai (Việt Nam, châu Á, Mỹ), lọc quốc gia / thể loại, tự đổi nguồn khi nguồn chết,
  nhớ vị trí, yêu thích, vừa xem. Nhập playlist M3U / Xtream Codes của riêng bạn.
- **Hero trang chủ** kiểu Netflix: chạy kênh Việt Nam và poster phim mới từ Bilibili, tuỳ chỉnh trong quản trị.
- **Bilibili** (bilibili.tv, phụ đề tiếng Việt): trang Khám phá, kênh đang theo dõi, tìm kiếm, dán link, trình phát
  chọn chất lượng, danh sách tập, nút **Thích**, đăng nhập bằng QR hoặc cookie.
- **Phim ngắn** (PineDrama): danh mục phim tiếng Việt tự cập nhật, phát các tập đang có link miễn phí (mục 8).
- **Tài khoản AnTV**: đăng ký / đăng nhập ngay trên header, chọn avatar hoạt hình, menu nhanh (Yêu thích, Đang xem,
  Bilibili, Đăng xuất). Đồng bộ giữa các thiết bị: yêu thích, vừa xem, vị trí xem, kênh Bilibili theo dõi,
  video Bilibili đã thích, phim ngắn đang xem, bố cục trang chủ.
- **Sắp xếp giao diện** (*Cài đặt → Sắp xếp*): kéo đổi thứ tự / ẩn hàng trang chủ và hàng Bilibili, đổi thứ tự mục menu.

**Riêng web**: cài lên màn hình chính như app (PWA, hợp với iPhone), hỗ trợ tai thỏ / thanh trạng thái iOS,
nút tải APK cho Android trong Cài đặt.

**Riêng app Android**: tự kiểm tra và cài bản mới ngay trong app, Picture-in-Picture, giao diện TV điều khiển bằng remote.

---

## 3. Chạy thử trên máy tính

```bash
# Cửa sổ 1 — cầu nối
cd web/bilibili-bridge
node server.js                 # http://localhost:8899 — không cần npm install

# Cửa sổ 2 — web
cd web
npm install
npm run dev                    # http://localhost:5173
```

Khi chạy ở máy, Vite tự chuyển `/api` sang cầu nối cổng 8899 (`web/vite.config.ts`).

```bash
curl http://localhost:8899/health
curl "http://localhost:8899/tv/search?q=doraemon"
curl http://localhost:8899/pd/status
```

Muốn chạy cầu nối mà không tự cào phim ngắn: `PDTT_OFF=1 node server.js`.

---

## 4. Cài cầu nối lên VPS (aaPanel)

Phần này chỉ làm **một lần**. Sau đó mọi cập nhật đi qua mục 5.

### 4.1. Cài Node.js

aaPanel → *App Store* → **Node.js version manager** → cài **Node 22 LTS** (tối thiểu 18).

### 4.2. Lấy code về VPS

```bash
cd /www/wwwroot
git clone git@github.com:ThaiDuyKhang/songtv.git      # repo private: cần deploy key (mục 5)
cd songtv/web/bilibili-bridge
node server.js          # chạy thử: thấy "[bilibili-bridge] http://0.0.0.0:8899" là được, Ctrl+C để tắt
```

### 4.3. Tạo Node project

aaPanel → *Website* → *Node project* → *Add Node project*:

| Ô | Điền |
|---|---|
| Project directory | `/www/wwwroot/songtv/web/bilibili-bridge` |
| Run command | `start` (chạy `node server.js`) |
| Port | `8899` |
| Run user | `www` |
| Node version | 22 |

Chỉ chạy **một** bản cầu nối: không bật thêm PM2 cùng lúc, nếu không sẽ lỗi cổng 8899 bị chiếm.
(Không dùng aaPanel thì chạy bằng PM2: `pm2 start ecosystem.config.cjs && pm2 save && pm2 startup`.)

Cổng 8899 **không cần mở** trên tường lửa, bên ngoài đi vào qua nginx.

### 4.4. Tên miền + HTTPS + reverse proxy

1. DNS: bản ghi **A** `bili` → IP VPS. Ở Cloudflare thì để **đám mây xám (DNS only)**, vì cầu nối chuyển cả luồng video.
2. aaPanel → *Website* → *Add site* `bili.thaiduykhang.com` (Pure static).
3. Tab **SSL** → *Let's Encrypt* → *Apply* → bật **Force HTTPS**.
4. Tab **Reverse proxy** → Target `http://127.0.0.1:8899`, **Cache: tắt**. Bấm *Config file*, thay bằng:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8899;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header Connection "";
       proxy_buffering off;
       proxy_request_buffering off;
       proxy_cache off;
       proxy_read_timeout 300s;
       proxy_send_timeout 300s;
       client_max_body_size 5m;
   }
   ```

5. Kiểm tra: `https://bili.thaiduykhang.com/health`, `/tv/diag`, `/pd/status` đều ra JSON là xong.

### 4.5. Cấu hình cho cầu nối

Có hai cách đặt cấu hình, dùng cách nào cũng được:

- **File trong thư mục `data/`** (khuyên dùng, không lên git, sửa không cần khởi động lại):
  aaPanel → *Files* → `/www/wwwroot/songtv/web/bilibili-bridge/data/` → *New file*.
- **Biến môi trường** của Node project (hoặc `env` trong `ecosystem.config.cjs`), phải khởi động lại.

| Việc | File trong `data/` | Biến môi trường | Nội dung |
|---|---|---|---|
| Tài khoản quản trị | `site_admins` | `SITE_ADMINS` | Tên đăng nhập AnTV, cách nhau dấu phẩy, ví dụ `khang` |
| Tải APK / cập nhật app (repo private) | `github_token` | `GITHUB_TOKEN` | Token GitHub *fine-grained*, chỉ quyền **Contents: Read-only** cho repo `songtv` |
| Chỉ cho web của bạn gọi cầu nối | — | `ALLOW_ORIGINS` | `https://tv.thaiduykhang.com,https://songtv.<tên>.workers.dev` (trống = cho tất cả) |

Tạo token GitHub: GitHub → *Settings* → *Developer settings* → *Fine-grained tokens* → *Generate new token* →
*Only select repositories*: `songtv` → *Repository permissions* → **Contents: Read-only** → *Generate* →
dán vào file `data/github_token`.

Sau khi `data/` có file mới: `chown -R www:www /www/wwwroot/songtv/web/bilibili-bridge/data`.

---

## 5. Tự cập nhật cầu nối khi push (Git Manager)

Đang dùng **Git Manager trong Node project** của aaPanel:

1. aaPanel → *Website* → *Node project* → bấm tên project → **Git Manager**.
2. Tab *Repository*: `git@github.com:ThaiDuyKhang/songtv.git`, nhánh `main`. aaPanel hiện một **SSH public key**
   → GitHub → repo → *Settings* → **Deploy keys** → *Add deploy key* (không tick write access).
3. Tab *Script*: script chạy sau khi kéo code — khởi động lại Node project (xem mẫu trong skill/tài liệu triển khai
   của bạn). Không cần `npm install` vì cầu nối không có thư viện.
4. Tab *Webhook*: bật *Automatic deployment*, copy **Webhook URL** → GitHub → *Settings* → *Webhooks* →
   *Add webhook*: Payload URL = URL vừa copy, `application/json`, SSL verification *Disable*, *Just the push event*.
5. Thử: bấm **Deploy latest**; tab *Deployments* phải có commit mới nhất.

Lưu ý quan trọng:

- Mỗi lần deploy, code trên VPS bị đặt lại đúng như `origin/main`. **Đừng sửa code trực tiếp trên VPS** hay chạy
  `git am` / vá tay ở đó — lần push sau sẽ mất. Muốn sửa thì sửa trong repo rồi push.
- Thư mục `data/` không nằm trong git nên **không bao giờ bị ghi đè** khi deploy.
- Lúc deploy có thể có 2 tiến trình cầu nối chạy cùng lúc vài giây; tài khoản, phiên và danh mục phim ngắn đều
  đọc lại file trước khi ghi nên không mất dữ liệu, không bị đăng xuất.

---

## 6. Đưa web lên Cloudflare Workers

Cấu hình sẵn ở `web/wrangler.jsonc`. `web/worker.js` chỉ chạy ở `/`, `/index.html`, `/robots.txt`, `/sitemap.xml`
để chèn tên, meta, ảnh chia sẻ, mã xác minh Google/Bing lấy từ cầu nối (`BRIDGE_URL`); mọi file khác phục vụ thẳng.

**Nối GitHub (đang dùng):** Cloudflare → *Workers & Pages* → *Create* → *Import a repository* → repo `songtv`:

| Ô | Điền |
|---|---|
| Project name | `songtv` |
| Root directory | `web` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variable `VITE_BILI_BRIDGE` | `https://bili.thaiduykhang.com` |
| Build variable `NODE_VERSION` | `22` (khi build báo lỗi phiên bản Node) |

Tên miền riêng: Worker `songtv` → *Settings* → *Domains & Routes* → *Custom domain* → `tv.thaiduykhang.com`
(ở đây đám mây cam không sao vì là file tĩnh).

Deploy tay từ máy: `cd web && npm install && npm run build && npx wrangler deploy`.

Không dùng Cloudflare: build `npm run build` rồi trỏ một site aaPanel vào `web/dist`, thêm
`location /api/ { proxy_pass http://127.0.0.1:8899; … }` (các dòng giống mục 4.4); khi đó để trống `VITE_BILI_BRIDGE`.

---

## 7. Quản trị: admin, thương hiệu, hero, nội dung

Tài khoản có tên trong `data/site_admins` (mục 4.5) đăng nhập AnTV sẽ thấy thêm các thẻ quản trị trong **Cài đặt**.
Người khác không thấy phần cầu nối, nguồn phim hay thương hiệu.

| Thẻ | Chỉnh gì | Áp dụng cho |
|---|---|---|
| **Thương hiệu & SEO** | Tên, chữ nhấn, khẩu hiệu, logo, favicon, ảnh chia sẻ (OG), màu chủ đề, tiêu đề, mô tả, từ khoá, địa chỉ web, robots, mã xác minh Google/Bing | Web (kể cả khi chia sẻ link lên Facebook/Zalo) + app |
| **Hero trang chủ** | Nội dung (kênh + phim / chỉ kênh / chỉ phim), cách hiện ảnh dọc (phủ kín / poster bên phải), hiệu ứng zoom, số giây mỗi slide, số slide | Web + app (TV không zoom) |
| **Nội dung Bilibili** | Bật/tắt từng hàng lấy từ Bilibili (để trống = chỉ kênh đang theo dõi, ít bị chặn nhất), bật/tắt tìm kiếm Bilibili, bật/tắt **Phim ngắn PineDrama** | Web + app |

Cấu hình lưu ở `data/site.json` trên VPS, ảnh tải lên ở `data/site-files/`.

---

## 8. Phim ngắn PineDrama

Mục **Phim ngắn** có 3 tab: **Mới nhất**, **Xem miễn phí**, **Xem nhiều**, ô tìm kiếm (gõ không dấu được),
hàng **Đang xem dở**. Trang chủ web / điện thoại / TV có hàng **Phim ngắn mới**.

**Dữ liệu lấy từ đâu:** cầu nối (`lib/pdtt.js`) tự gọi API công khai của app PineDrama
(`com.ss.android.ttmd.video`), không cần API key, không dùng tài khoản:

- `/aweme/v1/search/drama/` → danh mục phim (tìm theo ~45 từ khoá, khu vực Việt Nam).
- `/tiktok/md/mini_drama/feed/v1/` (protobuf) → các tập đang được để **miễn phí**, có link mp4.

Chỉ giữ phim có **tên tiếng Việt có dấu**. Kết quả lưu ở `data/pd-catalog.json`.

**Khi nào cào:**

- Ngay sau khi cầu nối khởi động nếu cách cào vừa đổi (hằng số `CRAWL_VER` trong `lib/pdtt.js` — **tăng số này
  mỗi khi sửa cách cào** để deploy xong tự cào lại).
- Định kỳ mỗi **2 giờ**. Link mp4 giữ **5 giờ** rồi bỏ.
- Bấm tay: mở `https://bili.thaiduykhang.com/pd/crawl`, hoặc trên VPS chạy
  `cd /www/wwwroot/songtv/web/bilibili-bridge && node bin/pd-crawl.js` (in log từng bước).

**Phát video:** `/pd/play?id=&ep=` chuyển thẳng (302) tới mp4 trên CDN TikTok — không đi qua VPS, không tốn băng thông.
Tập chưa có link hiện mờ, không bấm được; phim chưa có tập nào hiện thông báo thay vì lỗi.

**Giới hạn thật:** feed công khai mỗi lần chỉ trả khoảng 12 tập, nên phần lớn phim chỉ có vài tập hoặc chưa có tập
nào xem được. Tập trả phí phải xem trong app PineDrama/TikTok; AnTV không mở khoá hay thanh toán thay.
Nội dung thuộc bản quyền PineDrama/TikTok và nhà sản xuất.

**Kiểm tra:** `https://bili.thaiduykhang.com/pd/status`

| Trường | Ý nghĩa |
|---|---|
| `series` | Số phim trong danh mục |
| `withFree` | Số phim đang có ít nhất 1 tập xem được |
| `running`, `phase`, `progress` | Đang cào, đang ở bước nào (`search` / `feed`), tiến độ |
| `okAt`, `attemptAt` | Lần cào thành công gần nhất / lần thử gần nhất (mili giây) |
| `error` | Lỗi gần nhất |
| `feed` | Số liệu bước feed: `ok`/`fail` số lần gọi, `items` số tập nhận, `cid` có mã phim, `mp4` có link, `ep` có số tập |

---

## 9. App Android

**Tải APK:** GitHub → *Releases* → tag `android-v<phiên bản>`, file `AnTV-<phiên bản>.apk`. Người dùng thường
tải ở **Cài đặt → Tải app Android** trên web (cầu nối chuyển tiếp từ GitHub, cần `github_token`).

**Cập nhật trong app:** *Cài đặt → Kiểm tra cập nhật*. App hỏi cầu nối `/app/latest` (chọn bản có `versionCode`
lớn nhất, không phụ thuộc thứ tự Releases), tải bằng trình tải của Android rồi mở trình cài đặt. Lần đầu Android hỏi
quyền *Cài ứng dụng không rõ nguồn gốc* cho AnTV.

**Giao diện:**

- Điện thoại: thanh dưới gồm Trang chủ (hero, kênh, Bilibili, phim ngắn, xem tiếp), Bilibili, Kênh, Thư viện, Cài đặt.
- TV box / Android TV (không có màn hình cảm ứng): tự mở **giao diện TV** — menu dọc bên trái, hero, các hàng cuộn
  ngang, điều khiển bằng remote, giữ OK để thêm/bỏ yêu thích. Trên điện thoại mở thử ở *Cài đặt → Mở giao diện TV*.
- Trình phát: tự đổi nguồn, tua, chọn chất lượng Bilibili, danh sách tập/kênh, phim ngắn tự sang tập kế,
  **Picture-in-Picture** (đóng cửa sổ PiP là dừng hẳn).

**Địa chỉ mặc định** (đổi trong *Cài đặt* của app, hoặc sửa code cho mọi máy):

- Dữ liệu kênh: `DEFAULT_BASE` trong `android/app/src/main/java/vn/songtv/app/Store.kt` (`https://tv.thaiduykhang.com`).
- Cầu nối: `DEFAULT_BRIDGE` trong `Bili.kt` (`https://bili.thaiduykhang.com`).

**Ra bản mới** — sửa `android/version.properties` trước khi push:

```properties
versionName=2.16.1     # số hiện cho người dùng
versionCode=41         # LUÔN lớn hơn lần trước, nếu không Android không cho cài đè
```

**CI** (`.github/workflows/android.yml`): chạy khi `android/**` thay đổi. Gồm `build` (ký APK, đính vào Releases),
`smoke` (cài lên máy ảo điện thoại, chụp màn hình), `smoke-tv` (máy ảo Android TV). Ảnh chụp đính vào release
`android-test`. Bước máy ảo đôi khi lỗi do máy ảo của GitHub ("device offline") — APK vẫn được đính nếu `build` xanh.

```bash
gh run list -R ThaiDuyKhang/songtv -L 3          # xem trạng thái
gh run view <id> -R ThaiDuyKhang/songtv --log-failed
```

**Khoá ký APK:** phải cùng một khoá thì mới cài đè được. Khoá ở `android/keystore/songtv-release.jks` — chỉ để
trong repo khi repo **private**. Chuyển sang public thì xoá file này và đặt GitHub Secrets `SONGTV_KEYSTORE_BASE64`
(file base64), `SONGTV_KEYSTORE_PASSWORD`, `SONGTV_KEY_ALIAS`, `SONGTV_KEY_PASSWORD`. Đổi khoá thì mọi máy phải gỡ app cũ một lần.

**Build ở máy** (JDK 17 + Android SDK, hoặc mở `android/` bằng Android Studio):

```bash
cd android
./gradlew assembleRelease     # app/build/outputs/apk/release/AnTV-<phiên bản>.apk
```

---

## 10. File dữ liệu trên VPS

Tất cả nằm trong `web/bilibili-bridge/data/` (đổi bằng `DATA_DIR`), **không lên git**, không mất khi deploy.

| File | Chứa gì | Ghi chú |
|---|---|---|
| `sessions.json` | Phiên đăng nhập Bilibili (cookie) theo từng trình duyệt/máy | Bí mật. Xoá = đăng xuất Bilibili mọi nơi |
| `accounts/users.json`, `accounts/tokens.json` | Tài khoản AnTV (mật khẩu băm scrypt) và phiên đăng nhập | Bí mật |
| `accounts/<id>.json` | Dữ liệu đồng bộ của từng tài khoản: yêu thích, vừa xem, vị trí xem, theo dõi… | |
| `site.json`, `site-files/` | Cấu hình thương hiệu, hero, nội dung; ảnh logo/favicon/OG | |
| `tv-cache.json` | Bộ nhớ đệm dùng chung của API Bilibili (giảm bị chặn 412) | Xoá được bất kỳ lúc nào |
| `pd-catalog.json`, `pd-state.json` | Danh mục phim ngắn, trạng thái lần cào | Xoá được, sẽ tự cào lại |
| `site_admins` | Danh sách tài khoản quản trị | Bạn tự tạo |
| `github_token` | Token đọc Releases | Bí mật, bạn tự tạo |

---

## 11. Chi phí

| Hạng mục | Tốn gì |
|---|---|
| Web trên Cloudflare Workers | **0 đồng.** File tĩnh miễn phí không giới hạn; `worker.js` chỉ chạy ở 4 đường dẫn nên khó chạm hạn mức 100.000 request/ngày. |
| Cầu nối trên VPS | CPU/RAM rất nhẹ (~50–100 MB RAM). |
| Băng thông VPS | Video **Bilibili** đi qua VPS: ~0,3–0,5 GB/giờ ở 720P, ~1 GB/giờ ở 1080P mỗi người xem. Kênh truyền hình và **phim ngắn không đi qua VPS**. |
| GitHub Actions | Repo private có hạn mức phút miễn phí hằng tháng; mỗi lần build app ~8–10 phút (3 job). |

---

## 12. Xử lý sự cố

Bước đầu tiên: mở `https://bili.thaiduykhang.com/tv/diag` (Bilibili) hoặc `/pd/status` (phim ngắn).

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Video Bilibili đứng ở *Đang lấy luồng…* | Cache reverse proxy đang bật, hoặc VPS tải CDN chậm/bị chặn | Tắt cache, kiểm tra `proxy_buffering off;` (mục 4.4). Xem dòng `cdn` trong `/tv/diag`. |
| Bilibili báo **412** / *từ chối yêu cầu* | Bilibili tạm chặn IP VPS vì gọi nhiều | Cầu nối tự trả dữ liệu đệm (tới 3 ngày). Giảm hàng Bilibili trong *Nội dung Bilibili* (để trống = chỉ kênh theo dõi). |
| Web báo *Không gọi được cầu nối* | Cầu nối không chạy, sai địa chỉ, hoặc `http` thay vì `https` | Mở `/health`. Không ra JSON → xem log Node project. |
| Console có chữ **CORS** | `ALLOW_ORIGINS` thiếu địa chỉ web | Thêm đúng địa chỉ (có `https://`, không `/` cuối), khởi động lại. |
| *EADDRINUSE* cổng 8899 | Chạy 2 cầu nối (Node project + PM2) | Giữ một cách. |
| Bị đăng xuất sau mỗi lần cập nhật | Bản cầu nối rất cũ, hoặc `data/` không ghi được | Deploy bản mới nhất; `chown -R www:www …/data`. |
| Không thấy thẻ quản trị trong Cài đặt | Tên đăng nhập chưa có trong `data/site_admins` | Thêm tên, đăng xuất rồi đăng nhập lại. |
| Nút tải APK / cập nhật app báo lỗi | Thiếu hoặc hết hạn `data/github_token` | Tạo token mới (mục 4.5). |
| App báo *đã mới nhất* dù Releases có bản mới | `versionCode` không tăng | Tăng `versionCode`, push lại. |
| Cài APK báo *xung đột* | Bản cũ ký khoá khác | Gỡ app cũ một lần rồi cài. |
| Phim ngắn: `series` = 0 | VPS không gọi được API TikTok, hoặc đang cào lần đầu | Đợi 3–4 phút; xem `error` trong `/pd/status`; chạy `node bin/pd-crawl.js` xem log (`HTTP 403` = bị chặn IP; `EACCES` = `data/` không ghi được). |
| Phim ngắn: `withFree` = 0 | Bước feed không lấy được tập | Xem khối `feed` trong `/pd/status`: `fail` cao = lỗi mạng/bị chặn; `items` > 0 mà `cid`/`ep` = 0 = app PineDrama đổi định dạng, cần sửa `lib/pdproto.js`. |
| Phim ngắn báo *bỏ qua: tiến trình khác đang cào* | Một lượt cào đang chạy | Bình thường, đợi xong (~3–4 phút). |
| iPhone không phát Bilibili | iOS dưới 17.1 | Cập nhật iOS. |
| PWA trên iPhone bị thanh trạng thái che | Bản web cũ còn trong bộ nhớ | Xoá app khỏi màn hình chính, mở lại web, *Thêm vào MH chính*. |
| Cloudflare build lỗi Node | Node cũ | Biến build `NODE_VERSION=22`. |

---

## 13. Bảo mật

- Không đưa lên GitHub và không gửi cho ai: mọi thứ trong `data/` (cookie, tài khoản, `github_token`), mật khẩu VPS.
  `data/` đã nằm trong `.gitignore`.
- Khoá ký APK chỉ được nằm trong repo khi repo private (mục 9).
- Đặt `ALLOW_ORIGINS` để người lạ không dùng cầu nối làm proxy xem video bằng băng thông VPS.
- Cầu nối chỉ chuyển tiếp tới tên miền Bilibili; phim ngắn chuyển hướng thẳng tới CDN TikTok, không mở được trang khác.
- Token GitHub chỉ cấp quyền *Contents: Read-only* cho đúng repo này.
- Không sửa code trực tiếp trên VPS (mục 5).

---

## 14. Tham khảo nhanh

**Biến môi trường của cầu nối**

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8899` | Cổng lắng nghe |
| `DATA_DIR` | `web/bilibili-bridge/data` | Thư mục dữ liệu (mục 10) |
| `ALLOW_ORIGINS` | trống = tất cả | Web được phép gọi |
| `TIMEOUT_MS` | `12000` | Thời gian chờ mỗi request tới Bilibili |
| `SITE_ADMINS` | — | Tài khoản quản trị (hoặc file `data/site_admins`) |
| `GITHUB_TOKEN` | — | Token đọc Releases (hoặc file `data/github_token`) |
| `GITHUB_REPO` | `ThaiDuyKhang/songtv` | Repo lấy APK |
| `PDTT_OFF` | `0` | `1` = tắt tự cào phim ngắn |
| `PDTT_DELAY` | `3000` | Chờ bao nhiêu ms sau khởi động mới kiểm tra lượt cào đầu |
| `PDTT_HOST` | `https://api-normal.tiktokv.com` | Máy chủ API PineDrama |

**Biến lúc build web** (`web/.env` hoặc *Build variables* trên Cloudflare)

| Biến | Ý nghĩa |
|---|---|
| `VITE_BILI_BRIDGE` | Địa chỉ cầu nối mặc định. Trống → web gọi `/api` trên chính tên miền của nó. |

**Cấu trúc repo**

```
web/
  src/
    App.tsx                     khung app, menu, định tuyến bằng state
    views/                      Home, Browse, Bilibili, BiliVideos, PineDrama, Library, ImportView, Settings
    components/                 Player, HeroCarousel, BiliVideoPlayer, PineDramaPlayer, AccountMenu,
                                BrandSettings, HeroSettings, BiliContentSettings, …
    lib/                        catalog, bili, biliVideo, pinedrama, sync (đồng bộ tài khoản), site (thương hiệu),
                                layout (sắp xếp), resume, pwa, …
  public/catalog/               dữ liệu kênh truyền hình (JSON tĩnh)
  public/manifest.webmanifest, sw.js, icons/   PWA
  worker.js, wrangler.jsonc     Cloudflare Workers
  bilibili-bridge/
    server.js                   định tuyến, CORS, live, /resolve, /health
    lib/tv.js, cn.js            bilibili.tv, bilibili.com (+ bộ nhớ đệm chống 412)
    lib/media.js                dựng MPD, chuyển tiếp luồng video
    lib/session.js              phiên Bilibili
    lib/accounts.js             tài khoản AnTV + đồng bộ + quản trị
    lib/site.js                 thương hiệu, hero, nội dung
    lib/app.js                  /app/latest, /app/apk (GitHub Releases)
    lib/pinedrama.js            /pd/* (phim ngắn)
    lib/pdtt.js, pdproto.js     cào danh mục PineDrama, đọc feed protobuf
    bin/pd-crawl.js             cào phim ngắn bằng tay
android/
  version.properties            phiên bản app
  keystore/                     khoá ký APK
  app/src/main/java/vn/songtv/app/      điện thoại: MainActivity, *Tab, PlayerActivity, Bili, Pine, Sync, Updater…
  app/src/main/java/vn/songtv/app/tv/   giao diện TV (Jetpack Compose)
.github/workflows/android.yml   build + cài thử APK
```

Chi tiết API cầu nối: `web/bilibili-bridge/README.md`. Chi tiết phần web: `web/README.md`.

---

Danh sách kênh + logo lấy từ dữ liệu công khai của [iptv-org](https://github.com/iptv-org/iptv). Dự án chỉ là trình phát,
không host video. Video Bilibili thuộc Bilibili và người đăng; phim ngắn thuộc PineDrama/TikTok và nhà sản xuất.
Cầu nối chỉ phục vụ xem cá nhân, không phải API chính thức của các nền tảng.
