// A Beszel hub on the home network (PocketBase API), with a self-signed certificate.
const metrics = { cpu: ['CPU', 'cpu'], memory: ['Memory', 'mp'], disk: ['Disk', 'dp'] }
let token = null

async function api(ctx, path, init = {}) {
  const base = ctx.settings.address.replace(/\/$/, '')
  const response = await ctx.fetch(base + path, init)
  if (!response.ok) throw Object.assign(new Error(`Beszel answered ${response.status}`), { status: response.status })
  return response.json()
}

async function login(ctx) {
  const body = await api(ctx, '/api/collections/users/auth-with-password', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identity: ctx.settings.email, password: ctx.secret('password') }),
  })
  token = body.token
}

async function systems(ctx) {
  if (!token) await login(ctx)
  try { return (await api(ctx, '/api/collections/systems/records?perPage=500', { headers: { authorization: token } })).items }
  catch (error) {
    if (error.status !== 401) throw error
    await login(ctx)
    return (await api(ctx, '/api/collections/systems/records?perPage=500', { headers: { authorization: token } })).items
  }
}

export async function catalog(ctx) {
  const out = []
  for (const system of await systems(ctx)) for (const [part, [label]] of Object.entries(metrics))
    out.push({ key: `${system.id}#${part}`, label: `${system.name} ${label}`, capabilities: ['sensor.number.v1'], partOf: system.id })
  return out
}

export async function refresh(ctx, keys) {
  const byId = new Map((await systems(ctx)).map(system => [system.id, system]))
  return keys.map(key => {
    const [id, part] = key.split('#')
    const system = byId.get(id)
    const value = system?.status === 'up' ? system.info?.[metrics[part]?.[1]] : undefined
    return Number.isFinite(value)
      ? { key, capability: 'sensor.number.v1', availability: 'ready', value: { value, unit: '%' } }
      : { key, capability: 'sensor.number.v1', availability: 'unavailable', value: null }
  })
}
