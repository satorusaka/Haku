// The Home Assistant tests run against both connections (HAK-568): the built-in one, and the extension that replaces it
// when HAKU_TEST_HOME_ASSISTANT is `extension` (v1-home-assistant-extension.test.mjs).
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { providerRegistry } from '@haku/contracts/widgets'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import { buildRelease } from '../../../packages/sdk/src/release-files.ts'
import { connectHomeAssistant as connectBuiltIn } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

export const extension = process.env.HAKU_TEST_HOME_ASSISTANT === 'extension'
const name = 'haku.home-assistant'
let built
const load = () => built ??= buildRelease(fileURLToPath(new URL('../../../extensions/home-assistant', import.meta.url))).then(({ manifest, module }) =>
  ({ name, code: module, runtime: runtimeDeclarationFromManifest(manifest), trustedCertificates: {} }))

/** Starts the extension the way the built-in connection starts, with everything it lists in use. */
async function connectExtension({ endpoint, credential, generation, settings }, onUpdate) {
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

export async function connectHomeAssistant(connection, onUpdate) {
  if (extension) return connectExtension(connection, onUpdate)
  const session = await connectBuiltIn(connection, onUpdate)
  return Object.assign(session, { declines: async action => !session.invoke(action) })
}

/** The first report after the baseline that says something changed: the built-in connection also sends those as events. */
export const firstChange = (updates, key, capability) => extension
  ? updates.filter(update => update.type === 'observations' && !update.baseline).flatMap(update => update.observations).find(item => item.key === key && item.capability === capability)
  : updates.find(update => update.type === 'event' && update.key === key)
