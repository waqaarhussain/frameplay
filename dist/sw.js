const cacheName = 'frameplay-app-12';
const appFiles = ['index.html', 'style.css?v=11', 'app.js?v=12', 'media-services.js', 'media-services.css?v=1', 'cinema.css?v=11', 'catalog.js', 'artwork.js', 'library.js', 'quality.js?v=10', 'playback-info.js?v=10', 'features.js', 'manifest.webmanifest',
  'vendor/hls-1.7.4.min.js', 'icon-192.png', 'icon-512.png', 'sample-art.jpg', 'flower-art.jpg', 'bunny-art.jpg', 'seek.jpg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(appFiles)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith('stillframe-app-') || key.startsWith('frameplay-app-')) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.headers.has('range')) return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match('index.html')) || Response.error()));
  } else if (appFiles.some(file => new URL(file, self.location.href).href === url.href)) {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(event.request)) || Response.error()));
  }
});
