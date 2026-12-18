// Service worker tối thiểu để Android cho "Cài đặt ứng dụng". Không lưu đệm gì → mỗi lần mở luôn là bản web mới nhất.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
