const prefix = '__HAKU_CACHE_PREFIX__'
const version = prefix + '__HAKU_VERSION__'
const shell = '/display/shell'
const assets = /* HAKU_ASSETS */ []
// Background image renditions never change, so the display keeps the ones it has shown for offline use (HAK-126).
// Kept by whole address: the query carries the height and blur, so one image can be sharp on one page and blurred on another.
const images = 'haku-display-images'
const imagePath = /^\/api\/v1\/runtime\/background-images\/[0-9a-f-]{36}\/renditions\/\d+$/
const imageLimit = 48
// The photos of Photos backgrounds (HAK-546), and the lists they come from. The page keeps what it plays next and drops the rest.
const photos = 'haku-display-photos'
const photoPath = /^\/api\/v1\/runtime\/photos\/[0-9a-f-]{36}\/renditions\/\d+$/
const playlistPath = /^\/api\/v1\/runtime\/photo-playlists\/[0-9a-f-]{36}$/

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll([shell, ...assets])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // The v3 Display (HAK-323) also clears the shells the v2 and v1 displays left behind.
    const known = key => /^haku-display-(?:v1-|v3-)?[a-f0-9]{16}$/.test(key)
    await Promise.all((await caches.keys()).filter(key => key !== version && known(key)).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  // Every kiosk opens /display (HAK-406); /display/fixture is the development page.
  if (request.mode === 'navigate' && /^\/display\/?$/.test(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.status < 500) return response
      } catch { /* The last installed shell supports offline startup. */ }
      return (await (await caches.open(version)).match(shell)) ?? Response.error()
    })())
  } else if (imagePath.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(images)
      const saved = await cache.match(request.url)
      if (saved) return saved
      const response = await fetch(request)
      if (response.ok) {
        await cache.put(request.url, response.clone())
        const keys = await cache.keys()
        await Promise.all(keys.slice(0, Math.max(0, keys.length - imageLimit)).map(key => cache.delete(key)))
      }
      return response
    })())
  } else if (photoPath.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(photos)
      const saved = await cache.match(request.url)
      if (saved) return saved
      const response = await fetch(request)
      if (response.ok) await cache.put(request.url, response.clone())
      return response
    })())
  } else if (playlistPath.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(photos)
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put(request.url, response.clone())
        // Haku answered: a list this display no longer shows is gone, saved or not.
        if (response.status < 500) return response
      } catch { /* The saved list plays offline. */ }
      return (await cache.match(request.url)) ?? Response.error()
    })())
  } else if (assets.includes(url.pathname)) {
    event.respondWith((async () => (await (await caches.open(version)).match(url.pathname)) ?? fetch(request))())
  }
})
