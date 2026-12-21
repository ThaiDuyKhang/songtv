# AnTV — phần web

Web app React chạy trên Cloudflare Workers (`https://tv.thaiduykhang.com`). Sau khi build là file tĩnh trong `dist/`;
riêng `worker.js` chèn thương hiệu / meta / SEO vào trang chủ, `robots.txt`, `sitemap.xml`.

Cài đặt, deploy, quản trị: **`README.md` ở thư mục gốc của repo**. API cầu nối: `bilibili-bridge/README.md`.

## 1. Tính năng

| Mục (menu) | Có gì |
|---|---|
| **Trang chủ** | Hero kiểu Netflix (kênh Việt Nam + poster phim mới Bilibili), kênh nổi bật, theo quốc gia / thể loại, Bilibili, Phim ngắn mới, Xem tiếp. Kéo đổi thứ tự / ẩn hàng |
| **Kênh** | ~3.300 kênh, 22 quốc gia, 28 thể loại, lọc + tìm |
| **Bilibili** | Khám phá, Đang theo dõi, tìm kiếm, dán link bilibili.tv, trình phát (chất lượng, tập, Thích, tự sang tập) |
| **Phim ngắn** | Mới nhất / Xem miễn phí / Xem nhiều, tìm kiếm, Đang xem dở, trình phát dọc tự sang tập kế |
| **Thư viện** | Yêu thích, Vừa xem, video Bilibili đã thích / đã xem |
| **Nhập nguồn** | Dán link hoặc nội dung M3U, tài khoản Xtream Codes |
| **Cài đặt** | Cầu nối, tài khoản Bilibili, cài lên màn hình chính, tải app Android, sắp xếp trang chủ / menu / hàng Bilibili; với quản trị: Thương hiệu & SEO, Hero, Nội dung Bilibili |

Khác:

- **Tài khoản AnTV**: nút *Đăng nhập* trên header mở hộp đăng nhập / đăng ký. Đăng nhập xong hiện avatar (chọn trong
  bộ avatar hoạt hình); bấm avatar mở menu Yêu thích, Đang xem, Bilibili, Đăng xuất. Dữ liệu đồng bộ với app Android
  qua cầu nối (`lib/sync.ts`).
- **PWA**: *Cài đặt → Cài lên màn hình chính* (Android/Chrome hiện nút cài; iPhone hướng dẫn *Chia sẻ → Thêm vào MH chính*).
  Có `manifest.webmanifest`, `sw.js`, icon trong `public/icons/`, xử lý vùng tai thỏ / thanh trạng thái iOS.
- **Trình phát kênh**: `hls.js` (Safari dùng HLS gốc), đổi nguồn tự động, nhớ vị trí khi đổi nguồn,
  toàn màn hình xoay ngang trên điện thoại (iPhone dùng toàn màn hình của Safari), Picture-in-Picture.
- **Danh sách kéo được** bằng chuột (`lib/dragScroll.ts`), thẻ cùng chiều cao.

## 2. Công nghệ

React 19 + TypeScript · Vite · Tailwind CSS · lucide-react · hls.js. Dữ liệu kênh là JSON tĩnh trong
`public/catalog/`, tải khi cần.

## 3. Chạy ở máy

```bash
npm install
npm run dev          # http://localhost:5173 — /api tự chuyển sang cầu nối ở cổng 8899
npm run build        # ra dist/
npm run preview      # xem bản build
npx tsc -b           # kiểm tra kiểu
npx eslint src       # kiểm tra code
```

Biến lúc build (`.env`, mẫu ở `.env.example`, hoặc *Build variables* trên Cloudflare):

| Biến | Ý nghĩa |
|---|---|
| `VITE_BILI_BRIDGE` | Địa chỉ cầu nối mặc định (`https://bili.thaiduykhang.com`). Trống → gọi `/api` trên chính tên miền web. |

Người dùng vẫn đổi được địa chỉ cầu nối trong *Cài đặt* (lưu trong trình duyệt).

## 4. Deploy

Push lên `main` → Cloudflare tự build (`npm run build`) và deploy (`npx wrangler deploy`), cấu hình ở `wrangler.jsonc`:

- `assets.directory = ./dist`, `not_found_handling = single-page-application`.
- `run_worker_first`: chỉ `/`, `/index.html`, `/robots.txt`, `/sitemap.xml` đi qua `worker.js`.
- `vars.BRIDGE_URL`: cầu nối để `worker.js` đọc cấu hình thương hiệu (`GET /site`).

Deploy tay: `npm run build && npx wrangler deploy`.

Host chỗ khác (nginx, aaPanel): trỏ web root vào `dist/`, thêm `try_files $uri $uri/ /index.html;` và proxy `/api/` sang
cầu nối (mẫu ở README gốc). Khi đó thương hiệu/SEO vẫn hiện trong app nhưng thẻ meta lúc chia sẻ link sẽ là mặc định.

## 5. Cấu trúc thư mục

```
src/
  App.tsx                    khung app: header, menu (thanh bên / thanh dưới điện thoại), định tuyến bằng state
  views/
    Home.tsx                 trang chủ (các hàng theo bố cục người dùng)
    Browse.tsx               mục Kênh
    Bilibili.tsx, BiliVideos.tsx   tab Bilibili
    PineDrama.tsx            mục Phim ngắn
    Library.tsx              thư viện
    ImportView.tsx           nhập M3U / Xtream
    Settings.tsx             cài đặt + các thẻ quản trị
  components/
    Player.tsx               trình phát kênh
    HeroCarousel.tsx         hero trang chủ
    BiliHome.tsx, BiliCards.tsx, BiliSearch.tsx, BiliLogin.tsx, BiliVideoPlayer.tsx
    PineDramaHome.tsx, PineDramaPlayer.tsx
    AccountMenu.tsx, Avatars.tsx      đăng nhập AnTV, avatar
    BrandSettings.tsx, HeroSettings.tsx, BiliContentSettings.tsx   thẻ quản trị
    OrderList.tsx            kéo sắp xếp hàng / menu
    ChannelCard.tsx, Flag.tsx, layout/, ui/
  lib/
    catalog.ts, types.ts, m3u.ts, health.ts      kênh truyền hình
    bili.ts, biliVideo.ts, biliFav.ts, follows.ts  Bilibili
    pinedrama.ts             API phim ngắn + nhớ tập đang xem
    sync.ts                  đồng bộ tài khoản (fav, recent, resume, follows, layout.web, profile, bfav, pdresume)
    site.ts                  cấu hình thương hiệu (useSite, saveSite)
    layout.ts                thứ tự / ẩn hàng và menu
    resume.ts, store.ts, profile.ts, avatars.tsx, pwa.ts, dragScroll.ts, utils.ts
public/
  catalog/                   index.json, featured.json, search.json, logos.json, c/<mã quốc gia>.json
  logos/, flags/             logo kênh, cờ
  manifest.webmanifest, sw.js, icons/   PWA
scripts/                     công cụ làm dữ liệu kênh (lọc, tải logo)
worker.js                    chèn meta/SEO trên Cloudflare
wrangler.jsonc               cấu hình Cloudflare Workers
bilibili-bridge/             cầu nối (README riêng)
```

## 6. Dữ liệu kênh

- Lấy từ dữ liệu công khai của [iptv-org](https://github.com/iptv-org/iptv), đã lọc chỉ giữ châu Á + Mỹ
  (3.341 kênh, 6.146 nguồn, 22 quốc gia, 28 thể loại — bản ngày 2026-12-17).
- Chỉ là đường dẫn nguồn phát công khai, không host video. Logo thuộc bản quyền từng đài.
- Kênh trả phí không có trong danh sách công khai — dán playlist / tài khoản của bạn ở *Nhập nguồn*.
- Một số kênh chặn phát trong trình duyệt (CORS / khu vực) → web tự thử nguồn khác.
