// A stand-in Home Assistant with one light for deploy/check-compose.sh, which runs it from the Haku image. Its account
// and entity stay the same across restarts, as a real server's do.
import { fakeHomeAssistant } from '../apps/server/test-support/fake-ha-v1.mjs'

const credential = process.env.HAKU_SMOKE_PROVIDER_TOKEN
if (!credential) throw new Error('Set the disposable provider token.')
const provider = await fakeHomeAssistant({ after: () => {} }, '0.0.0.0', 8123)
const registryId = '7d0c5f4be2a94f0a8c1b3e6d5a4f2c10'
Object.assign(provider, { credential, accountId: '2b9e1f7ac3d84e55b6a0d1c2e3f4a5b6', registryId,
  registry: [{ id: registryId, entity_id: provider.entityId, disabled_by: null }] })
