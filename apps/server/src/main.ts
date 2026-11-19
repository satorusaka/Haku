import { createApp } from './app.ts'
import { connectDatabase, migrate } from './db.ts'

const { DATABASE_URL, HAKU_ORIGIN, HAKU_PORT, HAKU_HOST, HAKU_OIDC_ISSUER, HAKU_OIDC_CLIENT_ID, HAKU_OIDC_CLIENT_SECRET } = process.env
if (!DATABASE_URL || !HAKU_ORIGIN) throw new Error('Set DATABASE_URL and HAKU_ORIGIN before starting Haku.')
const origin = new URL(HAKU_ORIGIN)
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
if ((origin.protocol !== 'https:' && !(local && origin.protocol === 'http:')) || origin.href !== origin.origin + '/') {
  throw new Error('HAKU_ORIGIN must be an HTTPS origin, or a loopback HTTP origin for local development.')
}
const port = Number(HAKU_PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HAKU_PORT must be a valid port.')
const oidc = HAKU_OIDC_ISSUER && HAKU_OIDC_CLIENT_ID && HAKU_OIDC_CLIENT_SECRET
  ? { issuer: HAKU_OIDC_ISSUER, clientId: HAKU_OIDC_CLIENT_ID, clientSecret: HAKU_OIDC_CLIENT_SECRET }
  : undefined
if (!oidc && [HAKU_OIDC_ISSUER, HAKU_OIDC_CLIENT_ID, HAKU_OIDC_CLIENT_SECRET].some(Boolean)) {
  throw new Error('Set all three OIDC settings to enable optional owner linking.')
}
const secret = process.env.HAKU_SECRET ? Buffer.from(process.env.HAKU_SECRET, 'base64') : undefined
if (secret && secret.length !== 32) throw new Error('HAKU_SECRET must encode 32 bytes in base64.')
const pool = connectDatabase(DATABASE_URL)
try {
  await migrate(pool)
  const { app, setupCode } = await createApp({ pool, origin: origin.origin, fixture: process.env.HAKU_FIXTURE === '1', secret, oidc, logging: true })
  await app.listen({ host: HAKU_HOST ?? '127.0.0.1', port })
  if (setupCode) console.info(`One-time Haku owner setup code (valid 30 minutes)\n${setupCode}`)
  let closing = false
  async function close() {
    if (closing) return
    closing = true
    await app.close()
    await pool.end()
  }
  process.on('SIGTERM', () => { void close() })
  process.on('SIGINT', () => { void close() })
} catch (error) {
  await pool.end()
  throw error
}
