import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Khi chạy ở máy (npm run dev / preview): /api được chuyển sang cầu nối Bilibili ở cổng 8899
// (chạy song song: cd bilibili-bridge && node server.js), nên không phải dán địa chỉ cầu nối.
const bridge = { '/api': { target: 'http://127.0.0.1:8899', changeOrigin: true } }

export default defineConfig({
  plugins: [react()],
  server: { proxy: bridge },
  preview: { proxy: bridge },
})
