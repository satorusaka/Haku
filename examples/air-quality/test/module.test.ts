import assert from 'node:assert/strict'
import test from 'node:test'
import { startModule } from 'haku-sdk/testing'

const household = { latitude: 1.29027, longitude: 103.85196, timeZone: 'Asia/Singapore' }

test('reads the levels at the rounded location', async t => {
  const module = await startModule({ household, respond: () => Response.json({ current: { pm2_5: 12.4, pm10: null } }) })
  t.after(() => module.stop())
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['PM2.5', 'PM10'])
  assert.deepEqual(await module.refresh(), [
    { key: 'pm2_5', capability: 'sensor.number.v1', value: { value: 12.4, unit: 'µg/m³', digits: 0 } },
    { key: 'pm10', capability: 'sensor.number.v1', value: null },
  ])
  assert.equal(module.requests[0]!.url.searchParams.get('latitude'), '1.29')
})

test('says so when the service is down', async t => {
  const module = await startModule({ household, respond: () => new Response('', { status: 503 }) })
  t.after(() => module.stop())
  await module.catalog()
  await assert.rejects(module.refresh(), /answered 503/)
})
