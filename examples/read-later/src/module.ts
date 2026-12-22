import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeContext } from 'haku-sdk/runtime'

type Settings = { address: string }

async function unread(ctx: RuntimeContext<Settings>) {
  const server = ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`
  const response = await ctx.fetch(new URL('/api/articles/count?unread=true', server), { headers: { 'x-api-key': ctx.secret('apiKey') } })
  // Say so only when the key itself is the problem: Haku then waits for a new one instead of trying again.
  if (response.status === 401) throw ctx.keyRejected('The server doesn’t know this key.')
  if (response.status === 403) throw ctx.keyRejected('This key is missing the articles.read permission.')
  if (!response.ok) throw new Error(`The server answered ${response.status}.`)
  return (await response.json<{ count: number }>()).count
}

export const { catalog, refresh } = defineRuntimeModule<Settings>({
  // Asking once here checks the key while the Owner is still in the connect form.
  async catalog(ctx) {
    await unread(ctx)
    return [{ key: 'unread', label: 'Unread articles', icon: 'bookmark', capabilities: ['sensor.number.v1'] }]
  },
  async refresh(ctx, keys) {
    const count = await unread(ctx)
    return keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: count, unit: 'articles', digits: 0 } }))
  },
})
