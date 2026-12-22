/* Keeps a copy of the app on the device so it opens without a connection.
   Online, the newest version is always fetched first. */
const PREFIX = 'sale-scout-', CACHE = PREFIX + '1';
const FILES = ['./', 'icon.png', 'apple-touch-icon.png', 'manifest.webmanifest'];
const FONTS = 'https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@600;700;800&display=swap';

async function saveFonts(cache) {
  const res = await fetch(FONTS);
  if (!res.ok) return;
  const css = await res.clone().text();
  await cache.put(FONTS, res);
  const latin = css.split('/* latin */').slice(1).map(block => block.match(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/)?.[1]);
  await Promise.all([...new Set(latin.filter(Boolean))].map(url => cache.add(url)));
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map(url => new Request(url, { cache: 'reload' })));
  await saveFonts(cache).catch(() => {}); // the app still works with a standard font
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  // Other apps on the same github.io address keep their own caches.
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

async function page() {
  const cache = await caches.open(CACHE), saved = await cache.match('./');
  const fresh = fetch('./', { cache: 'no-cache' }).then(async res => {
    if (res.ok) await cache.put('./', res.clone());
    return res;
  });
  if (!saved) return fresh;
  // Weak signal: use the saved copy after three seconds.
  const slow = new Promise(resolve => setTimeout(resolve, 3000, saved));
  return Promise.race([fresh.then(res => res.ok ? res : saved, () => saved), slow]);
}

async function asset(request) {
  const cache = await caches.open(CACHE), saved = await cache.match(request.url);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) await cache.put(request.url, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url), root = new URL('./', self.location);
  if (request.method !== 'GET' || url.pathname.endsWith('/worker.js')) return;
  if (request.mode === 'navigate' && (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html')) event.respondWith(page());
  else if (url.href.startsWith(root.href) || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') event.respondWith(asset(request));
});
