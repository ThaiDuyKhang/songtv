/**
 * Chạy cầu nối bằng PM2 (tự khởi động lại khi lỗi / khi VPS khởi động lại):
 *   pm2 start ecosystem.config.cjs && pm2 save
 * Sửa xong file này: pm2 restart ecosystem.config.cjs --update-env
 */
module.exports = {
  apps: [
    {
      name: 'bilibili-bridge',
      script: 'server.js',
      cwd: __dirname,
      instances: 1, // giữ 1: phiên đăng nhập lưu trong 1 file, chạy nhiều bản sẽ ghi đè nhau
      max_memory_restart: '300M',
      env: {
        PORT: 8899,
        // Nơi lưu phiên đăng nhập Bilibili (có cookie) — thư mục phải ghi được
        DATA_DIR: `${__dirname}/data`,
        // Chỉ cho web của bạn gọi cầu nối. Bỏ trống = cho tất cả.
        ALLOW_ORIGINS: '',
      },
    },
  ],
}
