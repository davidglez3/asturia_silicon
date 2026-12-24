// Keeps what the page has already downloaded, so the machine also boots without a connection.
// Its address carries the version of the machine: another one starts a new cache.
const CACHE = `poc-v86-${new URL(self.location.href).searchParams.get('v')}`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('poc-v86-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

async function answer(event) {
  const { request } = event;
  // Without a cache, or with no room left in it, the page works as if there were none.
  const cache = await caches.open(CACHE).catch(() => null);
  // Pages change; the images and the hashed files do not.
  const lasting = /^\/(vm|assets)\//.test(new URL(request.url).pathname);
  const kept = await cache?.match(request, { ignoreVary: true }).catch(() => undefined);
  if (lasting && kept) return kept;
  try {
    const response = await fetch(request);
    if (response.ok && cache) event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    if (kept) return kept;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request;
  if (method === 'GET' && new URL(url).origin === self.location.origin) event.respondWith(answer(event));
});
