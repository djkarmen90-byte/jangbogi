// 빌드할 때 파일 목록이 채워집니다.
const SHELL_CACHE = 'mart-shell-2b24b9a9ad08';
const OCR_CACHE = 'mart-ocr-v7';
const SHELL = ["./","assets/index-C5ovFYC9.js","assets/index-k5uznJHV.css","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png"];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('mart-') && key !== SHELL_CACHE && key !== OCR_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const page = e.request.mode === 'navigate';
    const hit = await caches.match(page ? new URL('./', self.registration.scope).href : url.origin + url.pathname);
    return hit ?? fetch(e.request);
  })());
});
