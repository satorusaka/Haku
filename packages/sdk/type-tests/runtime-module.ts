// The module API types (HAK-214) accept a correct module and refuse a wrong one.
import { defineRuntimeModule } from '../src/runtime-module.ts'
import type { RuntimeSettingItem, RuntimeSettingRange } from '../src/runtime-module.ts'

export const { catalog, refresh } = defineRuntimeModule<{ address: string; every: number }>({
  async catalog(ctx) {
    const every: number = ctx.settings.every
    ctx.log('info', `every ${every}`)
    return [{ key: 'nas', label: 'NAS', capabilities: ['sensor.number.v1'], partOf: undefined }]
  },
  async refresh(ctx, keys) {
    const response = await ctx.fetch(ctx.settings.address + '/stats', { headers: { authorization: `Bearer ${ctx.secret('apiKey')}` } })
    const stats = await response.json<{ cpu: number }>()
    return keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: stats.cpu, unit: '%' } }))
  },
})

defineRuntimeModule({
  // @ts-expect-error a catalog returns resources with labels
  async catalog() { return [{ key: 'nas' }] },
  async refresh() { return [] },
})

type BusSettings = { place: { latitude: number; longitude: number } | null; stops: readonly { value: string; label: string; detail?: string }[] | null }
defineRuntimeModule<BusSettings>({
  async catalog(ctx) { return (ctx.settings.stops ?? []).map(stop => ({ key: stop.value, label: stop.label, capabilities: ['sensor.number.v1'] })) },
  async refresh() { return [] },
  async options(ctx, key, { query }) {
    const near = ctx.settings.place ? 'Nearest first' : undefined
    return [{ value: '83139', label: `${key} ${query}`, group: near }]
  },
})

// The newer inputs (HAK-842): items with fields of their own, ranges, several picks, and a search by a form.
type TripSettings = { bins: RuntimeSettingItem[]; quiet: RuntimeSettingRange; days: string[]; ahead: number | null }
defineRuntimeModule<TripSettings>({
  async catalog(ctx) { return ctx.settings.bins.map(bin => ({ key: bin.id, label: `${bin.name} ${ctx.settings.quiet.start} ${ctx.settings.days[0]}`, capabilities: ['sensor.number.v1'] })) },
  async refresh() { return [] },
  async options(ctx, key, { fields }) {
    if (!fields?.number) throw ctx.fieldError('number', 'Enter a number.')
    // @ts-expect-error a field error needs a message
    ctx.fieldError('number')
    return { options: [], message: 'Not that day.', try: [{ date: '2027-02-12' }] }
  },
})

defineRuntimeModule({
  async catalog() { return [] },
  async refresh() { return [] },
  // @ts-expect-error an option needs a label
  async options() { return [{ value: '1' }] },
})
