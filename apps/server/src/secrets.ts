import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const randomToken = () => randomBytes(32).toString('base64url')
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

export function sameToken(a: string, b: string) {
  return timingSafeEqual(Buffer.from(tokenHash(a), 'hex'), Buffer.from(tokenHash(b), 'hex'))
}

export async function passwordHash(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, 64) as Buffer
  return `${salt.toString('hex')}:${key.toString('hex')}`
}

export async function validPassword(password: string, encoded: string) {
  const [salt, saved] = encoded.split(':')
  const key = await derive(password, Buffer.from(salt, 'hex'), 64) as Buffer
  return timingSafeEqual(key, Buffer.from(saved, 'hex'))
}

export function seal(secret: string, key: Buffer) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64url')
}

export function unseal(secret: string, key: Buffer) {
  const raw = Buffer.from(secret, 'base64url')
  const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  cipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString('utf8')
}
