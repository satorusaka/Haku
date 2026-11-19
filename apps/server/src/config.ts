import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import type { PoolConfig } from 'pg'

function secretValue(env: NodeJS.ProcessEnv, name: string) {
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

export function serverOptions(env: NodeJS.ProcessEnv, production: boolean) {
  if (!env.HAKU_ORIGIN) throw new Error('Set HAKU_ORIGIN before starting Haku.')
  const origin = new URL(env.HAKU_ORIGIN)
  const localHttp = !production && origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
  if ((origin.protocol !== 'https:' && !localHttp) || origin.href !== origin.origin + '/') {
    throw new Error('HAKU_ORIGIN must be an HTTPS origin, or a loopback HTTP origin for local development.')
  }
  const issuer = env.HAKU_OIDC_ISSUER
  const clientId = env.HAKU_OIDC_CLIENT_ID
  const clientSecret = secretValue(env, 'HAKU_OIDC_CLIENT_SECRET')
  const oidc = issuer && clientId && clientSecret ? { issuer, clientId, clientSecret } : undefined
  if (!oidc && (issuer || clientId || clientSecret)) throw new Error('Set all three OIDC settings to enable optional owner linking.')
  const secretText = secretValue(env, 'HAKU_SECRET')
  const secret = secretText ? Buffer.from(secretText, 'base64') : undefined
  if ((production || secret) && secret?.length !== 32) throw new Error('HAKU_SECRET must encode 32 bytes in base64.')
  const proxyList = env.HAKU_TRUSTED_PROXIES?.trim()
  const trustedProxies = proxyList ? proxyList.split(',').map((value) => value.trim()) : undefined
  if (trustedProxies?.some((value) => !proxyAddress(value))) {
    throw new Error('HAKU_TRUSTED_PROXIES must contain IP addresses or CIDR ranges.')
  }
  return {
    origin: origin.origin,
    host: env.HAKU_HOST ?? '127.0.0.1',
    port: portNumber(env.HAKU_PORT ?? '3000', 'HAKU_PORT'),
    fixture: env.HAKU_FIXTURE === '1',
    oidc,
    secret,
    trustedProxies,
  }
}
