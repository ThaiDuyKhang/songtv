# SóngTV — web + app Android xem truyền hình

Repo gồm 2 phần:

| Thư mục | Nội dung |
|---|---|
| `web/` | Web app tĩnh (React + Vite + Tailwind + hls.js): ~9.500 kênh truyền hình công khai, lọc theo quốc gia/thể loại, yêu thích, nhập M3U/Xtream, tab **Bilibili live**, kèm `bilibili-bridge/` (cầu nối CORS cho live Bilibili) |
| `android/` | App Android native (Kotlin + ExoPlayer), chạy được cả TV box |

## Chạy web ở máy

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm run build      # bản production trong web/dist
```

Bản build là file tĩnh — host ở đâu cũng được (nginx, GitHub Pages, Cloudflare Pages, Vercel, Netlify).

## Build app Android

```bash
cd android
./gradlew assembleDebug     # APK ở app/build/outputs/apk/debug/
```

Cần JDK 17 + Android SDK. Đổi `BASE` trong
`android/app/src/main/java/vn/songtv/app/Catalog.kt` sang domain web của bạn.

## Bilibili live

`api.live.bilibili.com` không gửi header CORS nên trình duyệt chặn request từ domain khác.
Chạy cầu nối nhỏ đi kèm rồi dán địa chỉ vào tab **Bilibili live**:

```bash
cd web/bilibili-bridge
PORT=8899 node server.js
```

Không cần cài gói nào (thuần Node core). Chi tiết: `web/bilibili-bridge/README.md`,
hướng dẫn đầy đủ: `web/README.md`.

## Ghi chú

- `android/songtv.keystore` là khóa ký APK — giữ lại nếu muốn cập nhật app sau này,
  **đừng đẩy lên repo public**.
- `node_modules/`, `dist/`, `build/` đã nằm trong `.gitignore`.
- Danh sách kênh + logo lấy từ dữ liệu công khai của [iptv-org](https://github.com/iptv-org/iptv);
  dự án chỉ là trình phát, không host nội dung video.
