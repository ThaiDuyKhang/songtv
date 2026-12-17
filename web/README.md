# SóngTV — web xem truyền hình trực tuyến

Web app tĩnh (static) xem truyền hình nhiều nguồn: **10.462 kênh · 182 quốc gia · 15.897 nguồn phát**,
có tìm kiếm, lọc theo quốc gia / thể loại, kênh yêu thích, xem lại kênh vừa xem, trình phát HLS
tự nhảy sang nguồn khác khi nguồn chết, và cho phép dán playlist M3U / tài khoản Xtream Codes của riêng bạn.

Toàn bộ là HTML/CSS/JS tĩnh sau khi build — không cần server, không cần database.
Có thể host ở bất kỳ đâu: nginx, GitHub Pages, Cloudflare Pages, Vercel, Netlify, S3...

---

## 1. Tính năng

- **Trang chủ**: kênh nổi bật (nhiều nguồn phát nhất), lối tắt theo quốc gia, theo thể loại.
- **Duyệt kênh**: toàn bộ 10.462 kênh, lọc theo quốc gia + thể loại, phân trang.
- **Tìm kiếm**: tìm theo tên kênh, quốc gia, thể loại (có chỉ mục tìm kiếm rút gọn để tải nhanh).
- **Yêu thích**: lưu ở `localStorage`, không cần đăng nhập.
- **Xem lại**: danh sách kênh vừa xem.
- **Trình phát**: `hls.js` (fallback HLS native trên Safari/iOS), chuyển nguồn / chất lượng, toàn màn hình,
  cửa sổ nhỏ (Picture-in-Picture), tự thử nguồn kế tiếp khi nguồn hiện tại lỗi.
- **Nguồn riêng**: dán link M3U, dán nội dung playlist, hoặc nhập tài khoản Xtream Codes
  (`get.php` + user + pass) để dùng danh sách kênh của bạn.
- **Giao diện**: tối, tông "rạp phim đêm" + vàng đồng, chữ Be Vietnam Pro, responsive cho điện thoại.

## 2. Công nghệ

| Thành phần | Dùng gì |
|---|---|
| Framework | React 19 + TypeScript |
| Build | Vite |
| Style | Tailwind CSS |
| Icon | lucide-react |
| Animation | framer-motion |
| Video | hls.js |

Toàn bộ dữ liệu kênh là file JSON tĩnh trong `public/catalog/`, tải theo nhu cầu (lazy) nên trang đầu rất nhẹ.

## 3. Chạy ở máy

```bash
npm install
npm run dev          # http://localhost:5173
```

Build bản production:

```bash
npm run build        # kết quả trong dist/
npm run preview      # xem thử bản đã build
```

## 4. Deploy

Bản build là file tĩnh, chỉ cần trỏ web root vào thư mục `dist/`.

**nginx**

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/songtv/dist;
    index index.html;

    # file JSON/ảnh đã có hash hoặc không đổi tên → cache dài
    location ~* \.(json|webp|png|svg)$ {
        expires 7d;
        add_header Cache-Control "public";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

**GitHub Pages / Cloudflare Pages / Netlify / Vercel**: build command `npm run build`, output `dist`.
Nếu host ở thư mục con (ví dụ `user.github.io/songtv/`) thì thêm `base: '/songtv/'`
vào `vite.config.ts` rồi build lại.

## 5. Cấu trúc thư mục

```
src/
  App.tsx                 # khung app, định tuyến bằng state, tìm kiếm toàn cục
  components/
    ChannelCard.tsx       # thẻ kênh: logo + cờ quốc gia + badge nguồn
    Flag.tsx              # cờ quốc gia (png nội bộ)
    PlayerModal.tsx       # trình phát + chọn nguồn/chất lượng
    ImportSource.tsx      # nhập M3U / Xtream Codes
  views/
    Home.tsx              # trang chủ
    Browse.tsx            # duyệt theo quốc gia / thể loại
    Category.tsx          # một thể loại
    Country.tsx           # một quốc gia
    Favorites.tsx         # yêu thích
    Recent.tsx            # vừa xem
    Library.tsx           # nguồn riêng đã nhập
  lib/
    catalog.ts            # tải catalog, tìm kiếm, chuẩn hoá URL logo
    types.ts              # kiểu dữ liệu Channel
    store.ts              # localStorage: yêu thích, vừa xem, nguồn đã nhập
    m3u.ts                # parser M3U + Xtream Codes
public/
  catalog/
    index.json            # chỉ mục quốc gia / thể loại / số lượng
    featured.json         # kênh nổi bật
    search.json           # chỉ mục tìm kiếm
    logos.json            # id kênh → logo
    c/<code>.json         # kênh theo quốc gia (US, VN, IN, ...)
  logos/                  # logo kênh tải sẵn (.webp, 960 ảnh)
  flags/                  # cờ quốc gia (182 ảnh)
scripts/
  fetch-logos.py          # tải logo kênh về public/logos/
```

## 6. Dữ liệu kênh & logo

- Danh sách kênh + logo lấy từ dữ liệu công khai của **[iptv-org](https://github.com/iptv-org/iptv)**
  (`channels`, `streams`, `logos`, `countries`, `categories`). Dữ liệu chỉ là **đường dẫn nguồn phát công khai**,
  không host nội dung video.
- Ảnh logo trong `public/logos/` là ảnh đã thu nhỏ (≤200px, webp) của các đài; bản quyền thuộc về từng đài.
- Tải thêm logo về máy (khi mất mạng/CDN chặn):

  ```bash
  curl -o /tmp/logos.json https://iptv-org.github.io/api/logos.json
  LOGO_WORKERS=10 python3 scripts/fetch-logos.py /tmp/logos.json
  ```

  Script bỏ qua ảnh đã có, chạy lại nhiều lần được. Kênh không tải được logo sẽ hiển thị
  "huy hiệu" chữ viết tắt + màu riêng (vẫn nhận ra kênh), không bị ô trống.
- Cập nhật danh sách kênh: tải lại các file JSON từ iptv-org API rồi tạo lại `public/catalog/*.json`.

## 7. App Android (kèm theo)

Thư mục `android/` là app Kotlin + ExoPlayer (dùng danh sách kênh giống web).
Địa chỉ lấy dữ liệu kênh nằm ở hằng `BASE` trong `android/app/src/main/java/vn/songtv/app/Catalog.kt`
— đổi sang domain của bạn nếu deploy web ở chỗ khác.

Mở bằng Android Studio, hoặc build bằng Gradle:

```bash
cd android
./gradlew assembleDebug     # APK ở app/build/outputs/apk/debug/
```

## 8. Ghi chú

- Kênh phát công khai, miễn phí thì xem trực tiếp. Kênh trả phí (K+, VTVcab, Netflix...) **không** nằm trong
  danh sách công khai — muốn xem thì dán playlist / tài khoản bạn đang có, app phát thẳng, không giới hạn nguồn.
- Một số kênh chặn phát trong trình duyệt (CORS / geo) → web tự báo và thử nguồn khác.
- Dự án phục vụ mục đích cá nhân, học tập. Tôn trọng bản quyền của các đài truyền hình.
