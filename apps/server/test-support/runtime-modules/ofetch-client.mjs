// A runtime module that uses an ordinary npm HTTP client, unchanged (HAK-217). Bundled by the runtime test.
import { ofetch } from 'ofetch'

export async function catalog() {
  return [{ key: 'service', label: 'Service', capabilities: ['sensor.number.v1'] }]
}

export async function refresh(ctx, keys) {
  const api = ofetch.create({ baseURL: 'https://api.example.com', headers: { 'x-key': ctx.secret('apiKey') }, retry: 0 })
  const stats = await api('/stats', { query: { unit: 'percent' } })
  const posted = await api('/echo', { method: 'POST', body: { hello: 'world' } })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc')))
  const url = new URL('/a b?x=1', 'https://example.com')
  url.searchParams.append('y', 'two words')
  await new Promise(resolve => setTimeout(resolve, 5))
  return keys.map(key => ({
    key, capability: 'sensor.number.v1',
    value: { value: stats.value, unit: posted.received.hello === 'world' ? '%' : '?' },
    check: { digest: [...digest.slice(0, 4)], url: url.href, uuid: crypto.randomUUID().length, b64: btoa('hi'), clone: structuredClone({ d: [1, { e: 2 }] }) },
  }))
}

export async function failing() {
  try { await ofetch('https://evil.example.com/') } catch (error) { return String(error.message) }
  return 'reached'
}
