import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import type { PoolConfig } from 'pg'
import { V1StartupError } from './v1/database.ts'

export function secretValue(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name]
  const path = env[name + '_FILE']
  if (!path) return value
  if (value) throw new Error('Set only one of ' + name + ' and ' + name + '_FILE.')
  const secret = readFileSync(path, 'utf8').replace(/\r?\n$/, '')
  if (!secret || /[\r\n\0]/.test(secret)) throw new Error(name + '_FILE must contain one nonempty line.')
  return secret
}

function portNumber(value: string, name: string) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(name + ' must be a valid port.')
  return port
}

function proxyAddress(value: string) {
  const [address, prefix, ...rest] = value.split('/')
  const family = isIP(address)
  return family !== 0 && rest.length === 0 &&
    (prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)))
}

export function databaseConnection(env: NodeJS.ProcessEnv): string | PoolConfig {
  if (env.DATABASE_URL) {
    if (env.HAKU_DB_PASSWORD_FILE) throw new Error('Set only one of DATABASE_URL and HAKU_DB_PASSWORD_FILE.')
    return env.DATABASE_URL
  }
  const password = secretValue(env, 'HAKU_DB_PASSWORD')
  if (!password || !env.HAKU_DB_HOST || !env.HAKU_DB_USER || !env.HAKU_DB_NAME) {
    throw new Error('Set DATABASE_URL or the Haku database host, user, name, and password before starting Haku.')
  }
  return {
    host: env.HAKU_DB_HOST,
    user: env.HAKU_DB_USER,
    database: env.HAKU_DB_NAME,
    password,
    port: portNumber(env.HAKU_DB_PORT ?? '5432', 'HAKU_DB_PORT'),
  }
}

/** Where Docker publishes Haku, as someone at this server can open it, for the setup link in home network mode. */
function publishedAddress(env: NodeJS.ProcessEnv) {
  const port = /^[1-9]\d{0,4}$/.test(env.HAKU_HOST_PORT ?? '') ? env.HAKU_HOST_PORT : '3000'
  const bound = (env.HAKU_BIND_ADDRESS ?? '').replace(/^\[|\]$/g, '')
  const family = isIP(bound)
  if (!family || ['0.0.0.0', '127.0.0.1', '::', '::1'].includes(bound)) return `localhost:${port}`
  return `${family === 6 ? `[${bound}]` : bound}:${port}`
}

export function serverOptions(env: NodeJS.ProcessEnv) {
  // Without an address, Haku runs over plain HTTP on the home network only (ADR-043).
  const address = env.HAKU_ORIGIN?.trim()
  const origin = address ? URL.parse(address) : null
  if (address && origin?.protocol === 'http:') {
    throw new V1StartupError('HAKU_ORIGIN must start with https://. To run Haku over plain HTTP on your home network, leave it empty.')
  }
  if (address && (origin?.protocol !== 'https:' || origin.href !== origin.origin + '/')) {
    throw new V1StartupError('HAKU_ORIGIN must be an HTTPS address with nothing after it, such as https://haku.example.com.')
  }
  const issuer = env.HAKU_OIDC_ISSUER
  const clientId = env.HAKU_OIDC_CLIENT_ID
  const clientSecret = secretValue(env, 'HAKU_OIDC_CLIENT_SECRET')
  const oidc = issuer && clientId && clientSecret ? { issuer, clientId, clientSecret } : undefined
  if (!oidc && (issuer || clientId || clientSecret)) throw new V1StartupError('Set all three OIDC settings to enable optional owner linking.')
  if (oidc && !origin) throw new V1StartupError('Single sign-on needs HTTPS. Set HAKU_ORIGIN to Haku’s HTTPS address, or remove the HAKU_OIDC settings.')
  const only = env.HAKU_OIDC_ONLY?.trim().toLowerCase() || 'false'
  if (only !== 'true' && only !== 'false') throw new V1StartupError('HAKU_OIDC_ONLY must be true or false.')
  const oidcOnly = only === 'true'
  if (oidcOnly && !oidc) throw new V1StartupError('HAKU_OIDC_ONLY needs the three other HAKU_OIDC settings.')
  const secretText = secretValue(env, 'HAKU_SECRET')
  const secret = secretText ? Buffer.from(secretText, 'base64') : undefined
  if (secret?.length !== 32) throw new V1StartupError('HAKU_SECRET must encode 32 bytes in base64.')
  const proxyList = env.HAKU_TRUSTED_PROXIES?.trim()
  const trustedProxies = proxyList ? proxyList.split(',').map((value) => value.trim()) : undefined
  if (trustedProxies?.some((value) => !proxyAddress(value))) {
    throw new V1StartupError('HAKU_TRUSTED_PROXIES must contain IP addresses or CIDR ranges.')
  }
  return {
    origin: origin?.origin ?? null,
    openAt: publishedAddress(env),
    host: env.HAKU_HOST ?? '127.0.0.1',
    port: portNumber(env.HAKU_PORT ?? '3000', 'HAKU_PORT'),
    oidc,
    oidcOnly,
    secret,
    trustedProxies,
  }
}
