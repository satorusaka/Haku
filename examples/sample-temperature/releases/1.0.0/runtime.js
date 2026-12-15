// Sample temperature readout: one thermometer on your network that answers { "temperature": <°C> }.
async function temperature(ctx) {
  const response = await ctx.fetch(ctx.settings.address)
  if (!response.ok) throw new Error('The thermometer answered ' + response.status + '.')
  const body = await response.json()
  if (typeof body?.temperature !== 'number') throw new Error('The answer has no temperature.')
  return body.temperature
}

globalThis.__module = {
  // Reading once here makes the connection test fail when the address is wrong.
  async catalog(ctx) {
    await temperature(ctx)
    return [{ key: 'living-room', label: 'Living room temperature', capabilities: ['sensor.number.v1'], icon: 'device_thermostat' }]
  },
  // A failed read throws, so the last value stays and goes stale.
  async refresh(ctx, keys) {
    const value = { value: await temperature(ctx), unit: '°C' }
    return keys.map(key => ({ key, capability: 'sensor.number.v1', value }))
  },
}
