import { startDatabase } from './postgres.mjs'
import { createServer } from '../../apps/server/dev/widgets/api.mjs'

const port = Number(process.env.WIDGET_LAB_PORT ?? 46330)
if (!Number.isInteger(port) || port < 20000 || port > 65533) throw Error('Expected a local development port')
const database = startDatabase()
const app = createServer(database.pool)
let closing
function shutdown() {
  return closing ??= app.close().finally(() => database.close())
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
try {
  await app.listen({ port, host: '127.0.0.1' })
  console.log('Widget lab API listening on http://127.0.0.1:' + port)
} catch (error) {
  await shutdown()
  throw error
}
