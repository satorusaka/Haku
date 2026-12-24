// What a module may use without importing it (HAK-625). A global here that the sandbox lacks fails only once it runs, so
// packages/sdk/test/testing.test.mjs checks that each one exists there.
export async function used() {
  console.log('Reading', { at: new Date().toLocaleDateString('en-SG', { weekday: 'long' }) })
  const names = ['b', 'a'].sort(new Intl.Collator('en', { numeric: true }).compare)
  const url = new URL('/a', 'https://example.com')
  const response = await fetch(url, { headers: new Headers({ accept: 'application/json' }), signal: AbortSignal.timeout(1000) })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(await response.text()))
  clearTimeout(setTimeout(() => {}, 10))
  return [names, digest.byteLength, crypto.randomUUID()]
}

// @ts-expect-error Haku decides when the module runs
setInterval(() => {}, 1000)
// @ts-expect-error there is no XML parser
new DOMParser()
// @ts-expect-error a module has no page
document.title
// @ts-expect-error nor Node's process
process.env
// @ts-expect-error ctx.connections opens sockets
new WebSocket('wss://example.com')
