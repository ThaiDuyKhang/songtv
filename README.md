# SóngTV — web + app Android xem truyền hình và Bilibili

SóngTV gồm 3 phần, chạy ở 3 nơi khác nhau:

| Phần | Thư mục | Là gì | Chạy ở đâu |
|---|---|---|---|
| **Web** | `web/` | React + Vite, ~3.300 kênh truyền hình công khai (châu Á + Mỹ), tab **Bilibili** (video bilibili.tv có phụ đề tiếng Việt) | File tĩnh — **Cloudflare Workers (miễn phí)** hoặc aaPanel/nginx |
| **Cầu nối Bilibili** | `web/bilibili-bridge/` | Server Node nhỏ: gọi API Bilibili, giữ phiên đăng nhập, chuyển luồng video | **VPS của bạn** (aaPanel), cần Node ≥ 18 |
| **App Android** | `android/` | Kotlin + ExoPlayer; giao diện điện thoại và giao diện TV riêng cho TV box | Điện thoại / TV box / Android TV |

```
 Trình duyệt / điện thoại
        │  (trang web)                         │  (API + video Bilibili)
        ▼                                      ▼
 songtv.tenmien.com                     bili.tenmien.com
 Cloudflare Workers (file tĩnh)         VPS aaPanel: nginx (https) → node server.js :8899
                                                     │
                                                     ▼
                                       api.bilibili.tv / CDN video Bilibili
```

Phần truyền hình chỉ cần web là chạy. **Phần Bilibili bắt buộc có cầu nối**, vì Bilibili không cho web
ở tên miền khác gọi API, và CDN video đòi đúng Referer.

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
    request đi ra từ IP của VPS. VPS ở châu Á (Singapore, Hồng Kông, Việt Nam…) hợp với bilibili.tv nhất.
- **Tên miền**, trỏ được bản ghi DNS (đặt ở Cloudflare càng tiện nếu web chạy trên Workers).
- **Tài khoản Cloudflare** (miễn phí) nếu đưa web lên Workers.
- **Máy tính có Node.js 22** (hoặc ≥ 20.19) nếu muốn build web ở máy. Không bắt buộc nếu để Cloudflare tự build.
- Tài khoản bilibili.tv nếu muốn đăng nhập, xem chất lượng cao, xem kênh đang theo dõi.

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

### 3.0. Đọc trước khi làm: chọn 1 cách chạy cầu nối

Cầu nối là một tiến trình Node phải chạy nền liên tục. Có hai cách, **chỉ chọn một**: chạy cả hai cùng lúc
thì cái sau báo lỗi cổng 8899 đã bị chiếm.

| | **Cách 1 — PM2** (khuyên dùng) | **Cách 2 — Node project của aaPanel** |
|---|---|---|
| Làm bằng | Vài lệnh terminal | Bấm chuột trong aaPanel |
| Cấu hình (`ALLOW_ORIGINS`…) | Sửa file `ecosystem.config.cjs` | Ô *biến môi trường* của project (một số bản aaPanel không có ô này → khi đó dùng cách 1) |
| Xem log, khởi động lại | `pm2 logs`, `pm2 restart` | Nút trong *Website → Node project* |

Mục 3.1–3.2 dùng chung cho cả hai cách. Mục 3.3 chia ra cách 1 hoặc cách 2, làm đúng phần mình chọn.

Hai điều cần biết trước khi làm phần tên miền (3.4–3.5):

- Tên miền cầu nối **phải để đám mây xám (DNS only)** nếu dùng Cloudflare, không bật đám mây cam.
- Reverse proxy trong aaPanel **phải tắt cache**. Cache của nginx cắt mất phần "chỉ lấy đoạn video này"
  của yêu cầu, video sẽ đứng mãi ở *Đang lấy luồng từ Bilibili…*.

### 3.1. Cài Node.js

Chọn một trong hai:

- **Bằng aaPanel:** *App Store* → tìm **Node.js version manager** → cài → chọn cài bản **Node 22 LTS**.
  Tên ứng dụng có thể hơi khác tuỳ bản aaPanel.
- **Bằng terminal** (Ubuntu/Debian; mở *Terminal* trong aaPanel hoặc SSH):

  ```bash
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs git
  node -v      # phải ra v22.x (tối thiểu v18)
  ```

### 3.2. Lấy code về VPS và chạy thử

> Repo để private thì clone bằng token: `git clone https://<TOKEN>@github.com/ThaiDuyKhang/songtv.git`.

```bash
cd /www/wwwroot
git clone https://github.com/ThaiDuyKhang/songtv.git
cd songtv/web/bilibili-bridge
node server.js       # chạy thử — thấy dòng "[bilibili-bridge] http://0.0.0.0:8899" là được
```

Mở terminal thứ hai trên VPS để thử:

```bash
curl http://127.0.0.1:8899/health
curl "http://127.0.0.1:8899/tv/search?q=doraemon" | head -c 500
```

Ra JSON có `"code":0` là VPS gọi được Bilibili. Quay lại cửa sổ đầu bấm `Ctrl+C` để dừng bản chạy thử
(bản chạy thử chỉ để kiểm tra, phải tắt đi trước khi làm bước 3.3, nếu không cổng 8899 sẽ bị chiếm).

### 3.3. Chạy nền

`ALLOW_ORIGINS` là danh sách web được phép gọi cầu nối, để người khác không dùng ké VPS của bạn xem video.
Ghi đúng địa chỉ web (có `https://`, không có `/` ở cuối), nhiều địa chỉ cách nhau dấu phẩy.
Chưa biết web nằm ở đâu thì để trống, làm xong mục 4 rồi điền.

#### Cách 1 — PM2

```bash
sudo npm install -g pm2
```

Sửa `web/bilibili-bridge/ecosystem.config.cjs` (bằng *Files* của aaPanel hoặc `nano`):

```js
env: {
  PORT: 8899,
  DATA_DIR: `${__dirname}/data`,          // nơi lưu phiên đăng nhập (có cookie)
  ALLOW_ORIGINS: 'https://songtv.tenmien.com,https://songtv.<tên-bạn>.workers.dev',
},
```

Chạy:

```bash
cd /www/wwwroot/songtv/web/bilibili-bridge
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup          # chép và chạy đúng dòng lệnh mà nó in ra → tự chạy khi VPS khởi động lại
pm2 logs bilibili-bridge --lines 20     # xem log
```

Sau này sửa `ecosystem.config.cjs` thì chạy `pm2 restart ecosystem.config.cjs --update-env`.

#### Cách 2 — Node project của aaPanel

*Website* → *Node project* → *Add Node project*:

| Ô | Điền |
|---|---|
| Project directory | `/www/wwwroot/songtv/web/bilibili-bridge` |
| Startup file / Run command | `server.js` |
| Port | `8899` |
| Node version | 22 |
| Biến môi trường (nếu có) | `ALLOW_ORIGINS=https://songtv.tenmien.com` |

Không tích ô gắn tên miền ở đây; tên miền và HTTPS làm ở mục 3.5.

---

Với cả hai cách: cổng 8899 **không cần mở** trên firewall, bên ngoài đi vào qua nginx.

### 3.4. Trỏ tên miền cho cầu nối

Thêm bản ghi DNS:

| Loại | Tên | Giá trị |
|---|---|---|
| A | `bili` | IP của VPS |

Nếu tên miền ở Cloudflare: **đám mây xám (DNS only)**. Cầu nối chuyển cả luồng video; gói miễn phí của
Cloudflare không cho dùng CDN (đám mây cam) để phát video lấy từ nơi khác, dễ bị bóp băng thông hoặc khoá.
HTTPS sẽ lấy bằng Let's Encrypt trên aaPanel ở bước dưới.

### 3.5. Tạo site, bật HTTPS và reverse proxy trong aaPanel

Nhắc lại: ở bước 3 dưới đây, **cache phải tắt**.

1. *Website* → *Add site* → Domain: `bili.tenmien.com`, PHP: *Pure static*, không cần database → *Submit*.
2. Mở site vừa tạo → tab **SSL** → *Let's Encrypt* → tích tên miền → *Apply*. Xong bật **Force HTTPS**.
3. Tab **Reverse proxy** → *Add reverse proxy*:
   - Name: `bridge`
   - Target URL: `http://127.0.0.1:8899`
   - Sent Domain: `$host`
   - **Cache: tắt.**
4. Bấm *Config file* của reverse proxy vừa tạo, thay toàn bộ nội dung bằng:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8899;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header Connection "";

       # Video đi thẳng, không đệm, không cache trong nginx
       proxy_buffering off;
       proxy_request_buffering off;
       proxy_cache off;
       proxy_read_timeout 300s;
       proxy_send_timeout 300s;
   }
   ```

   Lưu lại. aaPanel tự nạp lại nginx; nếu báo lỗi cú pháp thì xem lại dấu `;` và `}`.

5. Kiểm tra từ máy tính hoặc điện thoại:

   ```
   https://bili.tenmien.com/health
   https://bili.tenmien.com/tv/search?q=doraemon
   https://bili.tenmien.com/tv/diag
   ```

   Ra JSON là xong phần cầu nối. Trang `/tv/diag` thử luôn trang chủ Bilibili và tốc độ tải video từ VPS.

> Nginx không phải của aaPanel? Dùng nguyên khối `location /` ở trên trong `server { listen 443 ssl; … }`,
> lấy chứng chỉ bằng `certbot --nginx -d bili.tenmien.com`.

---

## 4. Đưa web lên Cloudflare Workers

Web SóngTV sau khi build chỉ là file tĩnh, Workers phục vụ miễn phí.
Cấu hình có sẵn ở `web/wrangler.jsonc`.

Trước khi làm, nên có sẵn địa chỉ cầu nối (`https://bili.tenmien.com`, mục 3) để điền vào biến
`VITE_BILI_BRIDGE` lúc build. Chưa có cũng được: web vẫn chạy, mỗi máy tự dán địa chỉ cầu nối ở
**Cài đặt** (thanh bên) của web.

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
   Bỏ trống thì mỗi máy phải tự dán địa chỉ cầu nối ở **Cài đặt** của web (lưu trong trình duyệt đó).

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

Điều kiện: tên miền phải đang dùng DNS của Cloudflare. Vào Worker `songtv` → **Settings** → **Domains & Routes**
→ **Add** → **Custom domain** → `songtv.tenmien.com`. Cloudflare tự tạo DNS và HTTPS.
Phần web là trang tĩnh nên đám mây cam ở đây không sao (khác với tên miền cầu nối ở mục 3.4).

### Sau khi có địa chỉ web

Quay lại VPS, điền địa chỉ web vào `ALLOW_ORIGINS` (mục 3.3), cả địa chỉ `workers.dev` lẫn tên miền riêng, rồi
khởi động lại cầu nối: cách 1 chạy `pm2 restart ecosystem.config.cjs --update-env` trong thư mục
`web/bilibili-bridge`; cách 2 bấm *Restart* ở Node project.

---

## 5. Hoặc: đưa web lên aaPanel cùng VPS

Không muốn dùng Cloudflare thì để web chung VPS với cầu nối. Cách này còn có cái lợi:
web gọi cầu nối qua `/api` trên chính tên miền của web, **không cần cấu hình địa chỉ cầu nối**.

Làm theo cách này thì **bỏ qua mục 3.4–3.5** (không cần tên miền `bili.tenmien.com`), nhưng vẫn phải
làm mục 3.1–3.3 để cầu nối chạy nền. Đừng điền `VITE_BILI_BRIDGE` khi build.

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
       proxy_cache off;
       proxy_read_timeout 300s;
       proxy_send_timeout 300s;
   }

   location ~* \.(json|webp|png|svg)$ {
       expires 7d;
       add_header Cache-Control "public";
   }
   ```

   Cầu nối tự bỏ tiền tố `/api`. Nếu trang có bật cache của aaPanel thì tắt cho `/api/`.

---

## 6. Dùng tab Bilibili

Mở web → tab **Bilibili** ở thanh bên (trên điện thoại: thanh dưới).

**Thiết lập cầu nối** (một lần cho mỗi trình duyệt, nếu lúc build không điền `VITE_BILI_BRIDGE`):
**Cài đặt** (thanh bên, hoặc biểu tượng bánh răng góc trên trên điện thoại) → ô *Cầu nối dữ liệu* →
dán `https://bili.tenmien.com` → **Kiểm tra & lưu**. Tab Bilibili báo chưa có cầu nối thì có nút *Mở Cài đặt*.

**Đăng nhập** (Cài đặt → *Tài khoản bilibili.tv*, hoặc nút góc phải tab Bilibili):

- **Quét mã QR**: mở app *Bilibili – Bstation* trên điện thoại → biểu tượng quét → quét mã → xác nhận.
- **Dán cookie** (khi quét QR không được): đăng nhập bilibili.tv trên máy tính bằng Chrome → `F12` →
  tab **Application** → **Cookies** → `https://www.bilibili.tv` → chép giá trị **SESSDATA** → dán vào ô →
  *Đăng nhập*. Dán cả dòng cookie cũng được.

Phiên đăng nhập gắn với **từng trình duyệt**: điện thoại và máy tính đăng nhập riêng.
Cookie nằm trên VPS (`web/bilibili-bridge/data/sessions.json`), không nằm trong trình duyệt.

**Khám phá** (trang chủ tab Bilibili): các hàng giống trang chủ bilibili.tv — Đề xuất, Lịch phát sóng anime,
Lồng tiếng, Phim ngắn, Vietsub, Hoạt hình, Hài hước, Âm nhạc. Bấm *Xem thêm* ở mỗi hàng để mở dạng lưới.
Đã đăng nhập thì hàng đầu tiên là **Mới từ kênh bạn theo dõi**.

**Đang theo dõi**: nút *Mới nhất* gom video của mọi kênh bạn theo dõi, sắp xếp mới nhất trước;
bấm tên một kênh để chỉ xem kênh đó; *Tất cả kênh* để xem danh sách kênh.

**Tìm và xem:**

- Gõ từ khoá → *Tìm*. Ra cả video lẫn kênh.
- Hoặc **dán link** bilibili.tv: `https://www.bilibili.tv/vi/video/4801913947167232`, link phim
  `…/play/<season>/<tập>`, link rút gọn `bili.im/…`.
- Trong trình phát: chọn chất lượng, danh sách tập (tự chuyển tập khi hết), bấm tên kênh để xem video khác của kênh.
  Video luôn đi qua cầu nối.

Đăng nhập xong có chất lượng cao hơn (1080P…) và video cần đăng nhập. Chất lượng bị khoá hiện ổ khoá dưới video.

**Video đứng ở "Đang lấy luồng từ Bilibili…"**: sau 35 giây web báo lỗi kèm nút **Kiểm tra cầu nối**.
Bấm vào sẽ mở trang chẩn đoán (`/tv/diag?aid=…`) cho biết bước nào hỏng; xem mục 10.

**iPhone / iPad:** cần **iOS 17.1 trở lên** (Safari mới hỗ trợ kiểu phát video Bilibili dùng).

---

## 7. App Android

**Tải APK:** mỗi lần push, GitHub Actions tự build APK và đính vào **Releases** của repo, tag
`android-v<phiên bản>` (ví dụ `android-v2.1.0`, file `SongTV-2.1.0.apk`).

**Giao diện:**

- Điện thoại: tab Trang chủ (kênh Việt Nam đầu tiên), Duyệt (lọc theo quốc gia, thể loại), Của tôi, Cài đặt.
- TV box / Android TV (máy không có màn hình cảm ứng): app tự mở **giao diện TV** điều khiển bằng remote —
  menu dọc bên trái (bấm trái để mở), trang chủ có ô lớn hiện kênh đang chọn, các hàng kênh, lưới kênh có bộ lọc.
  Giữ OK trên một kênh để thêm/bỏ yêu thích. Trên điện thoại có thể mở thử ở *Cài đặt → Mở giao diện TV*.

**Nguồn danh sách kênh:** app tải danh sách từ web SóngTV (thư mục `/catalog`). Muốn dùng web của bạn:
trong app → **Cài đặt → Địa chỉ dữ liệu kênh** → điền địa chỉ web, ví dụ `https://songtv.tenmien.com`
(không thêm `/catalog`). Muốn đổi mặc định cho mọi máy: sửa `DEFAULT_BASE` trong
`android/app/src/main/java/vn/songtv/app/Store.kt`.

**Ra bản mới:** trước khi push, sửa `android/version.properties`:

```properties
versionName=2.1.1      # số hiện cho người dùng
versionCode=5          # LUÔN lớn hơn lần trước, nếu không Android không cho cài đè
```

**Khoá ký APK:** APK phải ký cùng một khoá thì mới cài đè được bản cũ. Khoá nằm ở
`android/keystore/songtv-release.jks`. Repo đang private nên để trong repo được; **nếu chuyển repo sang public**,
xoá file này khỏi repo và đưa vào GitHub Secrets (`SONGTV_KEYSTORE_B64` — nội dung file mã hoá base64,
`SONGTV_KEYSTORE_PASSWORD`, `SONGTV_KEY_ALIAS`, `SONGTV_KEY_PASSWORD`). Đổi khoá thì mọi máy phải gỡ app cũ một lần.

**Build ở máy** (cần JDK 17 + Android SDK, hoặc mở thư mục `android/` bằng Android Studio):

```bash
cd android
./gradlew assembleRelease     # APK ở app/build/outputs/apk/release/SongTV-<phiên bản>.apk
```

---

## 8. Chi phí

| Hạng mục | Tốn gì |
|---|---|
| Web trên Cloudflare Workers | **0 đồng.** Request tới file tĩnh miễn phí, không giới hạn. Web SóngTV không có code chạy trên Worker nên không đụng tới hạn mức 100.000 request/ngày của gói miễn phí. Giới hạn gói miễn phí: tối đa 20.000 file, mỗi file ≤ 25 MB . |
| Tên miền `workers.dev` | Miễn phí. |
| Tên miền riêng | Tiền mua tên miền hằng năm (nếu chưa có). |
| Cầu nối trên VPS | Dùng VPS đang có. CPU/RAM rất nhẹ (~50 MB RAM). |
| **Băng thông VPS** | Video Bilibili đi qua VPS: mỗi người đang xem tốn khoảng **0,3–0,5 GB/giờ ở 720P**, **~1 GB/giờ ở 1080P** (ước tính). Kênh truyền hình không đi qua VPS. Gói VPS có giới hạn băng thông/tháng thì để ý con số này. |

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
pm2 restart bilibili-bridge      # cách 1; cách 2 thì bấm Restart ở Node project
```

`ecosystem.config.cjs` có chỉnh sửa riêng của bạn → `git pull` có thể báo xung đột. Khi đó:
`git stash && git pull && git stash pop`, rồi kiểm tra lại file.

**Web:**

- Cloudflare Workers cách A: push lên GitHub là tự cập nhật.
- Cloudflare Workers cách B: `cd web && npm install && npm run build && npx wrangler deploy`.
- aaPanel (mục 5): `cd /www/wwwroot/songtv/web && git pull && npm ci && npm run build`.

**App Android:** tải APK mới ở Releases, cài đè lên bản cũ.

---

## 10. Xử lý sự cố

Bước đầu tiên luôn là mở trang chẩn đoán trên trình duyệt:
`https://bili.tenmien.com/tv/diag` (thêm `?aid=<số video>` để thử một video cụ thể).
Trang cho biết: đã đăng nhập chưa, trang chủ Bilibili có trả dữ liệu không, video có luồng phát không,
và VPS tải thử 4 KB video từ CDN Bilibili mất bao lâu.

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Video đứng ở *Đang lấy luồng từ Bilibili…* | Cache reverse proxy của aaPanel đang bật, hoặc VPS không tải được từ CDN | Tắt cache, thêm `proxy_cache off;` (mục 3.5). Xem dòng `cdn` trong trang chẩn đoán: lỗi hoặc rất chậm → VPS bị Bilibili chặn/giới hạn. |
| Tab Bilibili báo *Không gọi được cầu nối* | Sai địa chỉ, cầu nối không chạy, hoặc web `https` gọi cầu nối `http` | Mở `https://bili.tenmien.com/health`. Không ra JSON → `pm2 status`, `pm2 logs bilibili-bridge` (hoặc log Node project). Địa chỉ cầu nối phải là `https`. |
| Khám phá báo *bilibili.tv từ chối yêu cầu này (mã …)* | Bilibili chặn IP VPS hoặc đổi API | Xem mục `recommend` trong trang chẩn đoán. Các hàng tìm theo từ khoá vẫn hiện. Thử đăng xuất rồi đăng nhập lại. |
| *Cầu nối chưa có tính năng video — cập nhật server.js mới* | VPS đang chạy bản cầu nối cũ | `git pull` rồi khởi động lại cầu nối (mục 9). Nhớ có cả thư mục `lib/`. |
| `/health` mở được nhưng web báo lỗi, console có chữ **CORS** | `ALLOW_ORIGINS` chưa có địa chỉ web | Thêm đúng địa chỉ web (có `https://`, không `/` cuối) rồi khởi động lại cầu nối. |
| Lỗi *EADDRINUSE* / cổng 8899 đã bị chiếm | Đang chạy hai cầu nối (PM2 và Node project, hoặc bản chạy thử chưa tắt) | Giữ một cách (mục 3.0): `pm2 delete bilibili-bridge` hoặc xoá Node project. |
| Video báo *bị chặn theo khu vực* / *không trả về luồng phát* | Bilibili chặn video theo IP của VPS | Thử video khác; dùng VPS đặt ở châu Á (mục 1). |
| Có hình mà video giật, tua chậm | nginx đang đệm video | Kiểm tra `proxy_buffering off;` và đã tắt cache (mục 3.5). |
| Chỉ có 480P/720P, ổ khoá ghi *cần đăng nhập* / *VIP* | Chất lượng cao cần tài khoản hoặc VIP | Đăng nhập (mục 6). Nội dung VIP cần tài khoản có VIP. |
| Quét QR xong không đăng nhập được | Bilibili đổi cách trả cookie | Dùng cách **Dán cookie**. |
| Đang đăng nhập tự nhiên bị thoát | Cookie hết hạn, hoặc thư mục `data/` không ghi được | Đăng nhập lại. Kiểm tra quyền ghi: `ls -la web/bilibili-bridge/data`; log có dòng *không ghi được phiên*. |
| iPhone không phát video Bilibili | iOS dưới 17.1 | Cập nhật iOS, hoặc xem trên máy khác. Kênh truyền hình vẫn xem được. |
| Cài APK báo *xung đột* / *không cài được* | Bản cũ ký bằng khoá khác | Gỡ app cũ một lần rồi cài lại. |
| Cloudflare build lỗi phiên bản Node | Node quá cũ | Thêm biến build `NODE_VERSION` = `22`. |

Thử API từng bước bằng trình duyệt:
`/health` → `/tv/home` → `/tv/search?q=abc` → `/tv/video?aid=<số>` → `/tv/play?aid=<số>` → `/tv/diag?aid=<số>`.

---

## 11. Bảo mật

- `web/bilibili-bridge/data/sessions.json` chứa **cookie đăng nhập Bilibili** của mọi trình duyệt đã đăng nhập.
  File được tạo với quyền 600 và đã nằm trong `.gitignore`. Không chia sẻ, không đẩy lên GitHub.
  Muốn đăng xuất tất cả: xoá file này rồi khởi động lại cầu nối.
- Đặt `ALLOW_ORIGINS` để người lạ không dùng cầu nối của bạn làm proxy xem video bằng băng thông VPS.
- Mỗi trình duyệt chỉ giữ một mã phiên ngẫu nhiên; ai không có mã đó thì không dùng được tài khoản của bạn,
  kể cả khi biết địa chỉ cầu nối.
- Cầu nối chỉ chuyển tiếp tới các tên miền của Bilibili, không mở được trang web khác.

---

## 12. Tham khảo nhanh

**Biến môi trường của cầu nối** (`ecosystem.config.cjs`, ô biến môi trường của Node project, hoặc `PORT=… node server.js`):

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
  src/                    # React app (views/Bilibili*.tsx, views/Settings.tsx, lib/biliVideo.ts…)
  public/catalog/         # dữ liệu kênh truyền hình (JSON tĩnh)
  scripts/prune_catalog.py  # lọc kênh: chỉ giữ châu Á + Mỹ, bỏ kênh tin chiến sự / quân sự
  wrangler.jsonc          # cấu hình Cloudflare Workers
  .env.example            # mẫu biến lúc build
  bilibili-bridge/
    server.js             # điểm vào: định tuyến, CORS, /diag
    lib/tv.js             # bilibili.tv: trang chủ, bảng tin kênh theo dõi, tìm kiếm, phát
    lib/media.js          # dựng MPD, chuyển tiếp luồng video
    lib/session.js        # lưu phiên đăng nhập
    ecosystem.config.cjs  # cấu hình PM2
android/
  version.properties      # phiên bản app
  keystore/               # khoá ký APK
  app/src/main/java/vn/songtv/app/      # giao diện điện thoại, trình phát
  app/src/main/java/vn/songtv/app/tv/   # giao diện TV (Jetpack Compose)
```

Chi tiết API của cầu nối: `web/bilibili-bridge/README.md`. Chi tiết phần web truyền hình: `web/README.md`.

---

Danh sách kênh truyền hình + logo lấy từ dữ liệu công khai của [iptv-org](https://github.com/iptv-org/iptv).
Dự án chỉ là trình phát, không host nội dung video. Video Bilibili thuộc về Bilibili và người đăng;
cầu nối chỉ phục vụ xem cá nhân, không phải API chính thức của Bilibili.
