// 빌드할 때 파일 목록이 채워집니다.
const SHELL_CACHE = 'mart-shell-__VERSION__';
const OCR_CACHE = '__OCR_CACHE__';
const SHELL = __SHELL__;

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
