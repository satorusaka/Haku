const prefix = '__HAKU_CACHE_PREFIX__'
const version = prefix + '__HAKU_VERSION__'
const shell = '/display/shell'
const assets = /* HAKU_ASSETS */ []

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll([shell, ...assets])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const known = key => /^haku-display-[a-f0-9]{16}$/.test(key)
      || (prefix === 'haku-display-v1-' && /^haku-display-v1-[a-f0-9]{16}$/.test(key))
    await Promise.all((await caches.keys()).filter(key => key !== version && known(key)).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && /^\/display\/[^/]+\/?$/.test(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.status < 500) return response
      } catch { /* The last installed shell supports offline startup. */ }
      return (await (await caches.open(version)).match(shell)) ?? Response.error()
    })())
  } else if (assets.includes(url.pathname)) {
    event.respondWith((async () => (await (await caches.open(version)).match(url.pathname)) ?? fetch(request))())
  }
})
