import * as crypto from 'node:crypto'
import { V1StartupError } from '../../database.ts'

const params = { parallelism: 1, tagLength: 32, memory: 19456, passes: 2 }
const version = '$argon2id$v=19$m=19456,t=2,p=1$'
const dummySalt = crypto.randomBytes(16)
const dummyTag = crypto.randomBytes(32)

type Argon2 = (
  algorithm: 'argon2id',
  parameters: typeof params & { message: string; nonce: Buffer },
  callback: (error: Error | null, tag: Buffer) => void,
) => void

// The preview still supports Node 22. Resolve the Node 24 API only for the v1 entry point.
export function requireArgon2() {
  const argon2 = (crypto as typeof crypto & { argon2?: Argon2 }).argon2
  if (!argon2) throw new V1StartupError('Haku v1 requires Node.js 24.7 or later with Argon2 support.')
  return argon2
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    requireArgon2()('argon2id', { ...params, message: password, nonce: salt }, (error, tag) => {
      if (error) reject(error)
      else resolve(tag)
    })
  })
}

export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16)
  const tag = await derive(password, salt)
  return version + salt.toString('base64').replace(/=+$/, '') + '$' + tag.toString('base64').replace(/=+$/, '')
}

export async function verifyPassword(password: string, hash: string | undefined) {
  const fields = hash?.startsWith(version) ? hash.slice(version.length).split('$') : []
  const salt = Buffer.from(fields[0] ?? '', 'base64')
  const tag = Buffer.from(fields[1] ?? '', 'base64')
  const validFormat = fields.length === 2 && salt.length === 16 && tag.length === 32
  const actual = await derive(password, validFormat ? salt : dummySalt)
  const equal = crypto.timingSafeEqual(actual, validFormat ? tag : dummyTag)
  return validFormat && equal
}
