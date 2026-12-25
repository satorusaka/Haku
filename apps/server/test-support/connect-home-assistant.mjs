// Runs the Home Assistant extension against a fake Home Assistant, with everything it lists in use.
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { civilTime } from '@haku/extension-host/civil-time'
import { providerRegistry } from '@haku/contracts/widgets'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { buildRelease } from '../../../packages/sdk/src/release-files.ts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const name = 'haku.home-assistant'
let built
const load = () => built ??= buildRelease(fileURLToPath(new URL('../../../extensions/home-assistant', import.meta.url))).then(({ manifest, module }) =>
  ({ name, code: module, runtime: runtimeDeclarationFromManifest(manifest), trustedCertificates: {} }))

export async function connectHomeAssistant({ endpoint, credential, generation, settings }, onUpdate) {
  const used = new Set()
  const results = new Map()
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation, endpoint: 'haku-runtime://' + name, capabilities: providerRegistry, used: async () => used,
    context: { settings: { url: endpoint, token: credential, ...settings }, household: null, timeZone: 'Europe/London' },
  }, async (update, signal) => {
    if (update.type === 'result') results.set(update.invocationId, update.outcome)
    if (update.type === 'resources.changed') {
      for (const { key } of update.upserts) used.add(key)
      for (const key of update.retiredKeys) used.delete(key)
    }
    if (update.type === 'catalog.complete') {
      used.clear()
      for (const { key } of update.resources) used.add(key)
    }
    await onUpdate(update, signal)
  }, { runtimeModules: new Map([[name, await load()]]), runtimeTesting: { relistMs: 50 } })
  return Object.assign(session, {
    /** Whether the extension turns an action down, without Home Assistant hearing of it. */
    async declines(action) {
      if (!session.invoke(action)) return true
      while (!results.has(action.invocationId)) await new Promise(resolve => setTimeout(resolve, 5))
      return results.get(action.invocationId) === 'declined'
    },
  })
}

/** The first report after the baseline that says something changed. */
export const firstChange = (updates, key, capability) => updates.filter(update => update.type === 'observations' && !update.baseline)
  .flatMap(update => update.observations).find(item => item.key === key && item.capability === capability)

/** Dates in a time zone, as `ctx.time` answers them. */
export const zoneOf = zone => ({
  date: at => civilTime('date', String(at), zone).value, midnight: date => Date.parse(civilTime('midnight', date, zone).value),
})
