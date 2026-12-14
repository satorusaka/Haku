// The module API types (HAK-214) accept a correct module and refuse a wrong one.
import { defineRuntimeModule } from '../src/runtime-module.ts'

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
