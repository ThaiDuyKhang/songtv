# bilibili-bridge

Cầu nối nhỏ (Node, không cần cài gói nào) để web/app của bạn lấy được dữ liệu live Bilibili.

## Vì sao cần cái này

`api.live.bilibili.com` **không gửi header CORS**, nên trình duyệt chặn mọi request
từ tên miền khác. Muốn xem/phát live Bilibili trên web của mình thì phải có một máy
chủ đứng giữa: web gọi máy chủ của bạn → máy chủ gọi Bilibili → trả JSON kèm CORS.

Đây chính là máy chủ đó. Chạy trên VPS của bạn, mất 1 phút.

## Chạy

```bash
# Node >= 18
node server.js                 # mặc định cổng 8899
PORT=9000 node server.js       # đổi cổng
```

Kiểm tra:

```bash
curl http://127.0.0.1:8899/health
# {"ok":true,"upstream":"api.live.bilibili.com","now":"..."}
```

Chạy nền, tự khởi động lại (chọn 1 cách):

**pm2**
```bash
npm i -g pm2
pm2 start server.js --name bilibili-bridge
pm2 save && pm2 startup
```

**systemd** (`/etc/systemd/system/bilibili-bridge.service`)
```ini
[Unit]
Description=bilibili-bridge
After=network.target

[Service]
WorkingDirectory=/opt/bilibili-bridge
ExecStart=/usr/bin/node /opt/bilibili-bridge/server.js
Restart=always
Environment=PORT=8899

[Install]
WantedBy=multi-user.target
```
```bash
systemctl daemon-reload && systemctl enable --now bilibili-bridge
```

## Gắn HTTPS (bắt buộc nếu web của bạn chạy https)

Trình duyệt chặn `http://` khi trang là `https://`. Nên đặt cầu nối sau nginx/caddy:

```nginx
server {
    listen 443 ssl;
    server_name bili.tenmiencuaban.com;

    # ssl_certificate ... (certbot hoặc Cloudflare)

    location / {
        proxy_pass http://127.0.0.1:8899;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }
}
```

Hoặc nhanh hơn với Cloudflare: bật proxy (đám mây cam) cho bản ghi `bili` trỏ về IP VPS,
bật SSL "Full", là có https mà không phải cấu hình cert.

## Địa chỉ dùng trong web

| Cách chạy | Địa chỉ dán vào web |
|---|---|
| Cùng máy chủ với web, nginx trỏ `/bili/` về 8899 | `/bili` |
| Tên miền riêng có https | `https://bili.tenmiencuaban.com` |
| Chỉ chạy nội bộ, thử nhanh | `http://IP-VPS:8899` (chỉ được khi web cũng http) |

Trên web SongTV: mở tab **Bilibili** → ô **Cầu nối dữ liệu** → dán địa chỉ → **Kiểm tra & lưu**.
Lưu trong máy (localStorage), không cần build lại.

## API cầu nối mở ra

Mọi đường dẫn đều trả JSON của Bilibili nguyên bản:

```
GET /room/v1/room/get_user_recommend?page=1&page_size=24   # phòng đang hot
GET /room/v1/room/get_info?room_id=26815357                # thông tin 1 phòng
GET /xlive/web-room/v2/index/getRoomPlayInfo?room_id=...&protocol=0,1&format=0,1,2&codec=0,1&qn=10000&platform=web&ptype=8
GET /health                                                # kiểm tra sống
```

Danh sách đường dẫn được phép nằm ở mảng `ALLOW` trong `server.js` — cần thêm API khác
thì thêm một dòng regex vào đó.

Có thể gắn sau nginx với tiền tố `/api`, `/bili`, `/bridge` — server tự cắt tiền tố.

## Lấy link phát ra sao (logic trong web)

`getRoomPlayInfo` trả `data.playurl_info.playurl.stream[]`, mỗi stream có `protocol_name`
(`http_hls` / `http_stream`) và các `format[]` → `codec[]` → `url_info[]`.
Ghép link phát = `url_info.host` + `codec.base_url` + `url_info.extra`.

- `http_hls` → file `.m3u8`, phát bằng `hls.js` (hoặc Safari phát trực tiếp).
- `http_stream` → file `.flv`, cần `flv.js`.

Cầu nối chỉ chuyển JSON, **không chuyển luồng video**: trình duyệt tải video thẳng từ
CDN của Bilibili, nên băng thông VPS của bạn gần như không tốn.

Lưu ý link phát có hạn (khoảng 2 giờ) → mỗi lần mở phòng hãy gọi lại `getRoomPlayInfo`,
đừng lưu link vào database.

## Giới hạn thật

- Một số phòng / một số khu vực bị Bilibili chặn theo IP (thường là ngoài Trung Quốc).
  Cầu nối đặt ở đâu thì request đi từ IP đó — đặt VPS Trung Quốc/Hong Kong tỉ lệ phát được cao nhất.
- Đừng spam: gọi dồn dập sẽ bị chặn tạm IP. Danh sách phòng thì cache vài chục giây là đủ.
- Cầu nối này chỉ để xem cho cá nhân, không phải API chính thức của Bilibili.
