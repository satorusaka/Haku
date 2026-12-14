// Sample storage metrics 1.1.0: the availableBytes of each volume that a JSON endpoint on your network lists, in GiB.
// The endpoint answers { "volumes": [{ "id": "media", "label": "Media disk", "availableBytes": 2147483648 }] }.
const GiB = 1024 ** 3

async function volumes(ctx) {
  // Haku puts the token in place of the handle, and only for the address the Owner typed.
  const response = await ctx.fetch(ctx.settings.address, { headers: { authorization: 'Bearer ' + ctx.secret('token') } })
  if (!response.ok) throw new Error('The metrics endpoint answered ' + response.status + '.')
  const body = await response.json()
  if (!Array.isArray(body?.volumes)) throw new Error('The answer has no volumes list.')
  return body.volumes.filter(volume => typeof volume?.id === 'string' && volume.id).slice(0, 100)
}

globalThis.__module = {
  async catalog(ctx) {
    return (await volumes(ctx)).map((volume, order) => ({
      key: volume.id, label: String(volume.label || volume.id).slice(0, 120), capabilities: ['sensor.number.v1'], order,
    }))
  },
  // A failed read throws, so the last values stay and go stale; a volume that's gone reads as unavailable.
  async refresh(ctx, keys) {
    const listed = new Map((await volumes(ctx)).map(volume => [volume.id, volume]))
    return keys.map(key => {
      const bytes = listed.get(key)?.availableBytes
      return { key, capability: 'sensor.number.v1', value: typeof bytes === 'number' ? { value: bytes / GiB, unit: 'GiB' } : null }
    })
  },
}
