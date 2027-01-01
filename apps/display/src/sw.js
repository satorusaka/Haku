const prefix = '__HAKU_CACHE_PREFIX__'
const version = prefix + '__HAKU_VERSION__'
const shell = '/display/shell'
const assets = /* HAKU_ASSETS */ []
// Background image renditions never change, so the display keeps the ones it has shown for offline use (HAK-126).
// Kept by whole address: the query carries the height and blur, so one image can be sharp on one page and blurred on another.
const images = 'haku-display-images'
const imagePath = /^\/api\/v1\/runtime\/background-images\/[0-9a-f-]{36}\/renditions\/\d+$/
const imageLimit = 48
// An extension's own images (HAK-840), by digest and width. They never change either, and are kept apart so they never
// push out a background.
const extensionImages = 'haku-display-extension-images'
const extensionImageLimit = 96
const extensionImagePath = /^\/api\/v1\/runtime\/extension-images\/[0-9a-f]{64}$/
// The photos of Photos backgrounds (HAK-546), and the lists they come from. The page keeps what it plays next and drops the rest.
const photos = 'haku-display-photos'
const photoPath = /^\/api\/v1\/runtime\/photos\/[0-9a-f-]{36}\/renditions\/\d+$/
const playlistPath = /^\/api\/v1\/runtime\/photo-playlists\/[0-9a-f-]{36}$/

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // The shell comes from the server, not the browser's saved files: Haku 0.2 let browsers keep it for a year, so the
    // offline copy would start the earlier app (HAK-803).
    await (await caches.open(version)).addAll([new Request(shell, { cache: 'reload' }), ...assets])
    // A kiosk never closes its page, so a waiting worker would leave the earlier app as the offline copy.
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Also clears the shells that displays from before v0.1.0 left behind.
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
  } else if (imagePath.test(url.pathname) || extensionImagePath.test(url.pathname)) {
    const [name, limit] = imagePath.test(url.pathname) ? [images, imageLimit] : [extensionImages, extensionImageLimit]
    event.respondWith((async () => {
      const cache = await caches.open(name)
      const saved = await cache.match(request.url)
      if (saved) return saved
      const response = await fetch(request)
      if (response.ok) {
        await cache.put(request.url, response.clone())
        const keys = await cache.keys()
        await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(key => cache.delete(key)))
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
