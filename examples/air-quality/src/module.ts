import { defineRuntimeModule } from 'haku-sdk/runtime'

const levels = { pm2_5: 'PM2.5', pm10: 'PM10' }
type Answer = { current: Record<keyof typeof levels, number | null> }

export const { catalog, refresh } = defineRuntimeModule({
  // What the Owner can pick when they place the widget.
  catalog: () => Object.entries(levels).map(([key, label]) => ({ key, label, icon: 'air', capabilities: ['sensor.number.v1'] })),

  // The latest value of each one a display shows.
  async refresh(ctx, keys) {
    if (!ctx.household) throw new Error('Air quality needs the household location.')
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
    url.search = new URLSearchParams({
      latitude: String(ctx.household.latitude), longitude: String(ctx.household.longitude), current: Object.keys(levels).join(','),
    }).toString()
    const response = await ctx.fetch(url)
    if (!response.ok) throw new Error(`The air quality service answered ${response.status}.`)
    const { current } = await response.json<Answer>()
    return keys.map(key => {
      const value = current[key as keyof typeof levels] ?? null
      return { key, capability: 'sensor.number.v1', value: value === null ? null : { value, unit: 'µg/m³', digits: 0 } }
    })
  },
})
