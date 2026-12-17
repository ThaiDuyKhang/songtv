# SóngTV — web + app Android xem truyền hình và Bilibili

SóngTV gồm 3 phần, chạy ở 3 nơi khác nhau:

| Phần | Thư mục | Là gì | Chạy ở đâu |
|---|---|---|---|
| **Web** | `web/` | React + Vite, ~9.500 kênh truyền hình công khai, tab **Bilibili** (video bilibili.tv, bilibili.com, live) | File tĩnh — **Cloudflare Workers (miễn phí)** hoặc aaPanel/nginx |
| **Cầu nối Bilibili** | `web/bilibili-bridge/` | Server Node nhỏ: gọi API Bilibili, giữ phiên đăng nhập, chuyển luồng video | **VPS của bạn** (aaPanel), cần Node ≥ 18 |
| **App Android** | `android/` | Kotlin + ExoPlayer, chạy được cả TV box | Điện thoại / TV box |

```
 Trình duyệt / điện thoại
        │  (trang web)                         │  (API + video Bilibili)
        ▼                                      ▼
 songtv.tenmien.com                     bili.tenmien.com
 Cloudflare Workers (file tĩnh)         VPS aaPanel: nginx (https) → node server.js :8899
                                                     │
                                                     ▼
                                       api.bilibili.tv / api.bilibili.com / CDN video
```

Phần truyền hình chỉ cần web là chạy. **Phần Bilibili bắt buộc có cầu nối**, vì Bilibili không cho web
ở tên miền khác gọi API, CDN video đòi đúng Referer, còn tìm kiếm bilibili.com phải ký WBI.

Trong hướng dẫn, thay `tenmien.com` bằng tên miền thật của bạn. Ví dụ dùng 2 tên miền con:
`songtv.tenmien.com` (web) và `bili.tenmien.com` (cầu nối).

---

## Mục lục

1. [Cần chuẩn bị](#1-cần-chuẩn-bị)
2. [Chạy thử trên máy tính](#2-chạy-thử-trên-máy-tính)
3. [Cài cầu nối Bilibili lên VPS (aaPanel)](#3-cài-cầu-nối-bilibili-lên-vps-aapanel)
4. [Đưa web lên Cloudflare Workers](#4-đưa-web-lên-cloudflare-workers)
5. [Hoặc: đưa web lên aaPanel cùng VPS](#5-hoặc-đưa-web-lên-aapanel-cùng-vps)
6. [Dùng tab Bilibili](#6-dùng-tab-bilibili)
7. [App Android](#7-app-android)
8. [Chi phí](#8-chi-phí)
9. [Cập nhật phiên bản mới](#9-cập-nhật-phiên-bản-mới)
10. [Xử lý sự cố](#10-xử-lý-sự-cố)
11. [Bảo mật](#11-bảo-mật)
12. [Tham khảo nhanh](#12-tham-khảo-nhanh)

---

## 1. Cần chuẩn bị

- **VPS Linux có aaPanel** (Ubuntu/Debian/CentOS đều được), RAM 512 MB trở lên là đủ cho cầu nối.
  - Vị trí VPS ảnh hưởng tới việc xem được video nào: Bilibili chặn một số video theo khu vực,
    request đi ra từ IP của VPS. VPS ở châu Á (Singapore, Hồng Kông, Việt Nam…) thường hợp với bilibili.tv;
    nhiều video bilibili.com chỉ xem được từ Trung Quốc / Hồng Kông.
- **Tên miền**, trỏ được bản ghi DNS (đặt ở Cloudflare càng tiện nếu web chạy trên Workers).
- **Tài khoản Cloudflare** (miễn phí) nếu đưa web lên Workers.
- **Máy tính có Node.js 22** (hoặc ≥ 20.19) nếu muốn build web ở máy. Không bắt buộc nếu để Cloudflare tự build.
- Tài khoản Bilibili (bilibili.tv và/hoặc bilibili.com) nếu muốn đăng nhập, xem chất lượng cao, xem kênh đang theo dõi.

---

## 2. Chạy thử trên máy tính

Mở 2 cửa sổ terminal:

```bash
# Cửa sổ 1 — cầu nối Bilibili
cd web/bilibili-bridge
node server.js                 # http://localhost:8899 — không cần npm install

# Cửa sổ 2 — web
cd web
npm install
npm run dev                    # http://localhost:5173
```

Khi chạy ở máy, web tự chuyển `/api` sang cầu nối ở cổng 8899 (cấu hình trong `web/vite.config.ts`),
nên mở tab **Bilibili** là dùng được ngay, không phải dán địa chỉ cầu nối.

Kiểm tra cầu nối riêng:

```bash
curl http://localhost:8899/health
curl "http://localhost:8899/tv/search?q=doraemon"
```

> Máy tính ở Việt Nam gọi Bilibili trực tiếp được nên chạy thử ở máy cho kết quả gần giống VPS châu Á.

---

## 3. Cài cầu nối Bilibili lên VPS (aaPanel)

### 3.1. Cài Node.js

**Cách A — bằng aaPanel:** *App Store* → tìm **Node.js version manager** (hoặc *PM2 Manager*) → cài →
chọn cài bản **Node 22 LTS**. Tên ứng dụng có thể hơi khác tuỳ bản aaPanel.

**Cách B — bằng terminal** (Ubuntu/Debian; mở *Terminal* trong aaPanel hoặc SSH):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
node -v      # phải ra v22.x (tối thiểu v18)
```

Cài PM2 để giữ cầu nối chạy nền, tự bật lại khi lỗi hoặc khi VPS khởi động lại:

```bash
sudo npm install -g pm2
```

### 3.2. Lấy code về VPS

```bash
cd /www/wwwroot
git clone https://github.com/ThaiDuyKhang/songtv.git
cd songtv/web/bilibili-bridge
node server.js       # chạy thử — thấy dòng "[bilibili-bridge] http://0.0.0.0:8899" là được
```

Mở terminal thứ hai trên VPS để thử (hoặc bấm `Ctrl+C` ở cửa sổ trên rồi chạy lại sau):

```bash
curl http://127.0.0.1:8899/health
curl "http://127.0.0.1:8899/tv/search?q=doraemon" | head -c 500
```

Ra JSON có `"code":0` là VPS gọi được Bilibili. Bấm `Ctrl+C` để dừng bản chạy thử.

> Repo để private thì clone bằng token: `git clone https://<TOKEN>@github.com/ThaiDuyKhang/songtv.git`.

### 3.3. Cấu hình và chạy nền bằng PM2

Mở file `web/bilibili-bridge/ecosystem.config.cjs` (sửa bằng *Files* của aaPanel hoặc `nano`):

```js
env: {
  PORT: 8899,
  DATA_DIR: `${__dirname}/data`,          // nơi lưu phiên đăng nhập (có cookie)
  ALLOW_ORIGINS: 'https://songtv.tenmien.com,https://songtv.<tên-bạn>.workers.dev',
},
```

- `ALLOW_ORIGINS`: chỉ những web này được gọi cầu nối — tránh người khác dùng ké VPS của bạn để xem video.
  Ghi đúng địa chỉ web (có `https://`, không có `/` ở cuối), nhiều địa chỉ cách nhau dấu phẩy.
  Để trống `''` nếu chưa biết web sẽ nằm ở đâu, xong việc thì điền sau.

Chạy:

```bash
cd /www/wwwroot/songtv/web/bilibili-bridge
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup          # chép và chạy đúng dòng lệnh mà nó in ra → tự chạy khi VPS khởi động lại
pm2 logs bilibili-bridge --lines 20     # xem log
```

Sửa `ecosystem.config.cjs` xong thì chạy `pm2 restart ecosystem.config.cjs --update-env`.

> **Không dùng PM2?** aaPanel có mục *Website → Node project*: chọn thư mục `web/bilibili-bridge`,
> file chạy `server.js`, cổng `8899`, bản Node 22. Biến môi trường (`ALLOW_ORIGINS`…) điền ở ô
> biến môi trường của dự án, nếu bản aaPanel của bạn có. Chỉ dùng **một** trong hai cách, không chạy cả hai.

Cổng 8899 **không cần mở** trên firewall: bên ngoài đi vào qua nginx (bước sau).

### 3.4. Trỏ tên miền cho cầu nối

Thêm bản ghi DNS:

| Loại | Tên | Giá trị |
|---|---|---|
| A | `bili` | IP của VPS |

**Nếu tên miền ở Cloudflare: để đám mây XÁM (DNS only), không bật đám mây cam.**
Cầu nối chuyển cả luồng video; gói miễn phí của Cloudflare không cho dùng CDN (đám mây cam) để phát video
lấy từ nơi khác, dễ bị bóp băng thông hoặc khoá. HTTPS sẽ lấy bằng Let's Encrypt trên aaPanel ở bước dưới.

### 3.5. Tạo site, bật HTTPS và reverse proxy trong aaPanel

1. *Website* → *Add site* → Domain: `bili.tenmien.com`, PHP: *Pure static*, không cần database → *Submit*.
2. Mở site vừa tạo → tab **SSL** → *Let's Encrypt* → tích tên miền → *Apply*.
   Xong bật **Force HTTPS**.
3. Tab **Reverse proxy** → *Add reverse proxy*:
   - Name: `bridge`
   - Target URL: `http://127.0.0.1:8899`
   - Sent Domain: `$host`
   - **Tắt Cache** (nếu có ô cache).
4. Bấm *Config file* của reverse proxy vừa tạo (hoặc tab *Config* của site), sửa khối `location /` cho giống:

```nginx
location / {
    proxy_pass http://127.0.0.1:8899;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header Connection "";

    # Video đi thẳng, không đệm trong nginx — tua nhanh, không giật
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
}
```

   Lưu lại. aaPanel tự nạp lại nginx; nếu báo lỗi cú pháp thì xem lại dấu `;` và `}`.

5. Kiểm tra từ máy tính hoặc điện thoại:

```
https://bili.tenmien.com/health
https://bili.tenmien.com/tv/search?q=doraemon
```

Ra JSON là xong phần cầu nối.

> Nginx không phải của aaPanel? Dùng nguyên khối `location /` ở trên trong `server { listen 443 ssl; … }`,
> lấy chứng chỉ bằng `certbot --nginx -d bili.tenmien.com`.

---

## 4. Đưa web lên Cloudflare Workers

Web SóngTV sau khi build chỉ là file tĩnh (~1.200 file, ~15 MB), Workers phục vụ miễn phí.
Cấu hình có sẵn ở `web/wrangler.jsonc`.

### Cách A — nối GitHub, tự build mỗi lần push (khuyên dùng)

1. Vào <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Import a repository** (Workers)
   → kết nối GitHub → chọn repo `songtv`.
2. Thiết lập build:

   | Ô | Điền |
   |---|---|
   | Project name | `songtv` (trùng `name` trong `web/wrangler.jsonc`) |
   | Root directory / Path | `web` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |

3. Mục **Build variables** (biến lúc build) thêm:

   | Tên | Giá trị |
   |---|---|
   | `VITE_BILI_BRIDGE` | `https://bili.tenmien.com` |
   | `NODE_VERSION` | `22` (chỉ cần nếu build báo lỗi phiên bản Node) |

   `VITE_BILI_BRIDGE` gắn sẵn địa chỉ cầu nối vào web, mọi máy mở web là dùng được Bilibili ngay.
   Bỏ trống thì mỗi máy phải tự dán địa chỉ cầu nối trong tab Bilibili (lưu trong trình duyệt đó).

4. *Deploy*. Xong sẽ có địa chỉ dạng `https://songtv.<tên-bạn>.workers.dev`.

Từ giờ mỗi lần push lên nhánh chính, Cloudflare tự build và cập nhật.

### Cách B — deploy từ máy tính

```bash
cd web
npm install
cp .env.example .env          # sửa VITE_BILI_BRIDGE=https://bili.tenmien.com
npm run build
npx wrangler login            # mở trình duyệt đăng nhập Cloudflare (lần đầu)
npx wrangler deploy
```

### Gắn tên miền riêng

Tên miền phải đang dùng DNS của Cloudflare. Vào Worker `songtv` → **Settings** → **Domains & Routes**
→ **Add** → **Custom domain** → `songtv.tenmien.com`. Cloudflare tự tạo DNS và HTTPS.
Phần web là trang tĩnh nên đám mây cam ở đây không sao (khác với tên miền cầu nối ở mục 3.4).

### Sau khi có địa chỉ web

Quay lại VPS, điền địa chỉ web vào `ALLOW_ORIGINS` (mục 3.3), cả địa chỉ `workers.dev` lẫn tên miền riêng, rồi:

```bash
cd /www/wwwroot/songtv/web/bilibili-bridge
pm2 restart ecosystem.config.cjs --update-env
```

---

## 5. Hoặc: đưa web lên aaPanel cùng VPS

Không muốn dùng Cloudflare thì để web chung VPS với cầu nối. Cách này còn có cái lợi:
web gọi cầu nối qua `/api` trên chính tên miền của web, **không cần cấu hình địa chỉ cầu nối**.

1. Build trên VPS:

   ```bash
   cd /www/wwwroot/songtv/web
   npm ci
   npm run build            # ra thư mục web/dist
   ```

2. aaPanel → *Website* → *Add site* `songtv.tenmien.com` → *Site directory*: `/www/wwwroot/songtv/web/dist`
   → bật SSL Let's Encrypt như mục 3.5.
3. Tab *Config* của site, thêm vào trong `server { … }` (trên các khối `location` khác):

   ```nginx
   # Cầu nối Bilibili trên cùng tên miền: /api/... → node server.js
   location /api/ {
       proxy_pass http://127.0.0.1:8899;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header Connection "";
       proxy_buffering off;
       proxy_request_buffering off;
       proxy_read_timeout 300s;
       proxy_send_timeout 300s;
   }

   location ~* \.(json|webp|png|svg)$ {
       expires 7d;
       add_header Cache-Control "public";
   }
   ```

   Cầu nối tự bỏ tiền tố `/api`. Không cần làm site `bili.tenmien.com` ở mục 3.4–3.5 nữa
   (nhưng vẫn cần chạy cầu nối bằng PM2 như mục 3.1–3.3).

---

## 6. Dùng tab Bilibili

Mở web → tab **Bilibili** (biểu tượng sóng ở thanh bên / thanh dưới trên điện thoại).

**Kiểm tra cầu nối.** Dòng *Cầu nối dữ liệu* hiện địa chỉ đang dùng. Nếu báo *chưa thiết lập* hoặc lỗi:
bấm vào → dán `https://bili.tenmien.com` → **Kiểm tra & lưu**.

**Ba mục:**

- **bilibili.tv** — Bstation, bản quốc tế có tiếng Việt (link dạng `bilibili.tv/vi/video/…`, `bilibili.tv/vi/play/…`).
- **bilibili.com** — bản Trung Quốc (link dạng `bilibili.com/video/BV…`).
- **Live** — phòng phát trực tiếp `live.bilibili.com`.

**Tìm và xem:**

- Gõ từ khoá → *Tìm / Mở*. Ra cả video lẫn kênh.
- Hoặc **dán link bất kỳ**: `https://www.bilibili.tv/vi/video/4801913947167232`, link phim `…/play/<season>/<tập>`,
  `bilibili.com/video/BV…?p=2`, link rút gọn `b23.tv/…`, `bili.im/…`, link live. Web tự nhận ra trang nào.
- Trong trình phát: chọn chất lượng, danh sách tập/phần (tự chuyển tập khi hết), bấm tên kênh để xem các video khác của kênh.

**Đăng nhập** (nút *Đăng nhập bilibili.tv* / *bilibili.com* góc phải):

- **Quét mã QR**: mở app Bilibili trên điện thoại (bilibili.tv: app *Bilibili – Bstation*; bilibili.com: app *哔哩哔哩*)
  → biểu tượng quét → quét mã → xác nhận trên điện thoại.
- **Dán cookie** (khi quét QR không được): đăng nhập trang Bilibili trên máy tính bằng Chrome → `F12` →
  tab **Application** → **Cookies** → chọn `https://www.bilibili.tv` (hoặc `bilibili.com`) →
  chép giá trị **SESSDATA** → dán vào ô → *Đăng nhập*. Dán cả dòng cookie cũng được.

Đăng nhập xong sẽ có:

- Chất lượng cao hơn (1080P…), video cần đăng nhập. Chất lượng bị khoá hiện biểu tượng ổ khoá dưới video.
- **Kênh đang theo dõi** → bấm kênh để xem video của kênh.
- bilibili.com có thêm **Yêu thích** (các thư mục yêu thích) và **Xem sau**.

Phiên đăng nhập gắn với **từng trình duyệt**: điện thoại và máy tính đăng nhập riêng.
Cookie nằm trên VPS (`web/bilibili-bridge/data/sessions.json`), không nằm trong trình duyệt.

**Nút "Qua cầu nối" / "Thẳng từ CDN"** (dưới video):

- *Qua cầu nối* (mặc định): video đi qua VPS — chắc chạy nhất, tốn băng thông VPS.
- *Thẳng từ CDN*: trình duyệt tải thẳng từ Bilibili, không tốn băng thông VPS. Nếu Bilibili chặn,
  web tự quay về *Qua cầu nối*. Lựa chọn được nhớ riêng cho bilibili.tv và bilibili.com.

**iPhone / iPad:** cần **iOS 17.1 trở lên** (Safari mới hỗ trợ kiểu phát video Bilibili dùng). Máy cũ hơn sẽ báo không phát được.

---

## 7. App Android

App lấy danh sách kênh từ web. Đổi `BASE` trong
`android/app/src/main/java/vn/songtv/app/Catalog.kt` thành địa chỉ web của bạn, thêm `/catalog` ở cuối:

```kotlin
private const val BASE = "https://songtv.tenmien.com/catalog"
```

Build (cần JDK 17 + Android SDK, hoặc mở thư mục `android/` bằng Android Studio):

```bash
cd android
./gradlew assembleDebug     # APK ở app/build/outputs/apk/debug/
```

`android/songtv.keystore` là khoá ký APK — giữ lại nếu muốn cập nhật app sau này, **đừng đẩy lên repo public**.

---

## 8. Chi phí

| Hạng mục | Tốn gì |
|---|---|
| Web trên Cloudflare Workers | **0 đồng.** Request tới file tĩnh miễn phí, không giới hạn. Web SóngTV không có code chạy trên Worker nên không đụng tới hạn mức 100.000 request/ngày của gói miễn phí. Giới hạn gói miễn phí: tối đa 20.000 file, mỗi file ≤ 25 MB (SóngTV ~1.200 file). |
| Tên miền `workers.dev` | Miễn phí. |
| Tên miền riêng | Tiền mua tên miền hằng năm (nếu chưa có). |
| Cầu nối trên VPS | Dùng VPS đang có. CPU/RAM rất nhẹ (~50 MB RAM). |
| **Băng thông VPS** | Chỉ khi xem video ở chế độ *Qua cầu nối*: mỗi người đang xem tốn khoảng **0,3–0,5 GB/giờ ở 720P**, **~1 GB/giờ ở 1080P** (ước tính). Xem live hoặc chế độ *Thẳng từ CDN* gần như không tốn. Gói VPS có giới hạn băng thông/tháng thì để ý con số này. |

### Cầu nối có chạy trên Cloudflare Workers luôn được không?

Không khuyên dùng:

- Cầu nối chuyển cả luồng video. Cloudflare giới hạn việc phát video lấy từ nơi khác trên hạ tầng của họ
  ở các gói thường; Bilibili cũng hay chặn hoặc giới hạn khu vực với IP trung tâm dữ liệu của Cloudflare.
- Gói Workers miễn phí chỉ cho 10 ms CPU mỗi request và 100.000 request/ngày; một video được tải thành
  rất nhiều đoạn nhỏ, mỗi đoạn là một request.
- Phiên đăng nhập phải chuyển sang lưu trên Workers KV.

Vì vậy: **web để trên Workers (miễn phí), cầu nối để trên VPS**.

---

## 9. Cập nhật phiên bản mới

**Cầu nối (VPS):**

```bash
cd /www/wwwroot/songtv
git pull
pm2 restart bilibili-bridge
```

`ecosystem.config.cjs` có chỉnh sửa riêng của bạn → `git pull` có thể báo xung đột. Khi đó:
`git stash && git pull && git stash pop`, rồi kiểm tra lại file.

**Web:**

- Cloudflare Workers cách A: push lên GitHub là tự cập nhật.
- Cloudflare Workers cách B: `cd web && npm install && npm run build && npx wrangler deploy`.
- aaPanel (mục 5): `cd /www/wwwroot/songtv/web && git pull && npm ci && npm run build`.

---

## 10. Xử lý sự cố

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Tab Bilibili báo *Không gọi được cầu nối* | Sai địa chỉ, cầu nối không chạy, hoặc web `https` gọi cầu nối `http` | Mở `https://bili.tenmien.com/health` trên trình duyệt. Không ra JSON → `pm2 status`, `pm2 logs bilibili-bridge`. Địa chỉ cầu nối phải là `https`. |
| *Cầu nối chưa có tính năng video — cập nhật server.js mới* | VPS đang chạy bản cầu nối cũ (chỉ có live) | `git pull` rồi `pm2 restart bilibili-bridge` (mục 9). Nhớ có cả thư mục `lib/`. |
| `/health` mở được nhưng web báo lỗi, console có chữ **CORS** | `ALLOW_ORIGINS` chưa có địa chỉ web | Thêm đúng địa chỉ web (có `https://`, không `/` cuối) → `pm2 restart ecosystem.config.cjs --update-env`. |
| Video báo *bị chặn theo khu vực* / *không trả về luồng phát* | Bilibili chặn video theo IP của VPS | Thử video khác; muốn xem được nhiều hơn thì dùng VPS đặt ở nơi Bilibili cho phép (xem mục 1). |
| *bilibili.com tạm chặn yêu cầu (chống bot)* | Gọi quá nhiều trong thời gian ngắn (mã -352/-412) | Chờ vài phút. Đăng nhập tài khoản bilibili.com giúp ít bị chặn hơn. |
| Có hình mà video giật, tua chậm | nginx đang đệm video | Kiểm tra đã có `proxy_buffering off;` (mục 3.5) và đã tắt cache reverse proxy của aaPanel. |
| Chỉ có 480P/720P, ổ khoá ghi *cần đăng nhập* / *VIP* | Chất lượng cao cần tài khoản hoặc VIP | Đăng nhập (mục 6). Nội dung VIP cần tài khoản có VIP. |
| Quét QR xong không đăng nhập được | Bilibili đổi cách trả cookie | Dùng cách **Dán cookie**. |
| Đang đăng nhập tự nhiên bị thoát | Cookie hết hạn, hoặc thư mục `data/` không ghi được | Đăng nhập lại. Kiểm tra quyền ghi: `ls -la web/bilibili-bridge/data`; log PM2 có dòng *không ghi được phiên*. |
| iPhone không phát video Bilibili | iOS dưới 17.1 | Cập nhật iOS, hoặc xem trên máy khác. Live và kênh truyền hình vẫn xem được. |
| Cloudflare build lỗi phiên bản Node | Node quá cũ | Thêm biến build `NODE_VERSION` = `22`. |

Xem log cầu nối: `pm2 logs bilibili-bridge`. Thử API từng bước bằng trình duyệt:
`/health` → `/tv/search?q=abc` → `/tv/video?aid=<số>` → `/tv/play?aid=<số>`.

---

## 11. Bảo mật

- `web/bilibili-bridge/data/sessions.json` chứa **cookie đăng nhập Bilibili** của mọi trình duyệt đã đăng nhập.
  File được tạo với quyền 600 và đã nằm trong `.gitignore`. Không chia sẻ, không đẩy lên GitHub.
  Muốn đăng xuất tất cả: xoá file này rồi `pm2 restart bilibili-bridge`.
- Đặt `ALLOW_ORIGINS` để người lạ không dùng cầu nối của bạn làm proxy xem video bằng băng thông VPS.
- Mỗi trình duyệt chỉ giữ một mã phiên ngẫu nhiên; ai không có mã đó thì không dùng được tài khoản của bạn,
  kể cả khi biết địa chỉ cầu nối.
- Cầu nối chỉ chuyển tiếp tới các tên miền của Bilibili, không mở được trang web khác.

---

## 12. Tham khảo nhanh

**Biến môi trường của cầu nối** (`ecosystem.config.cjs` hoặc `PORT=… node server.js`):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8899` | Cổng lắng nghe |
| `DATA_DIR` | `web/bilibili-bridge/data` | Nơi lưu phiên đăng nhập |
| `ALLOW_ORIGINS` | *(trống = tất cả)* | Danh sách web được phép gọi, cách nhau dấu phẩy |
| `TIMEOUT_MS` | `12000` | Thời gian chờ mỗi request tới Bilibili |

**Biến lúc build web** (`web/.env` hoặc *Build variables* trên Cloudflare):

| Biến | Ý nghĩa |
|---|---|
| `VITE_BILI_BRIDGE` | Địa chỉ cầu nối mặc định. Trống → web gọi `/api` trên chính tên miền của nó. |

**Cấu trúc repo:**

```
web/
  src/                    # React app (views/Bilibili*.tsx, components/Bili*.tsx, lib/biliVideo.ts…)
  public/catalog/         # dữ liệu kênh truyền hình (JSON tĩnh)
  wrangler.jsonc          # cấu hình Cloudflare Workers
  .env.example            # mẫu biến lúc build
  bilibili-bridge/
    server.js             # điểm vào: định tuyến, live, CORS
    lib/tv.js             # bilibili.tv
    lib/cn.js             # bilibili.com (ký WBI)
    lib/media.js          # dựng MPD, chuyển tiếp luồng video
    lib/session.js        # lưu phiên đăng nhập
    ecosystem.config.cjs  # cấu hình PM2
android/                  # app Android
```

Chi tiết API của cầu nối: `web/bilibili-bridge/README.md`. Chi tiết phần web truyền hình: `web/README.md`.

---

Danh sách kênh truyền hình + logo lấy từ dữ liệu công khai của [iptv-org](https://github.com/iptv-org/iptv).
Dự án chỉ là trình phát, không host nội dung video. Video Bilibili thuộc về Bilibili và người đăng;
cầu nối chỉ phục vụ xem cá nhân, không phải API chính thức của Bilibili.
