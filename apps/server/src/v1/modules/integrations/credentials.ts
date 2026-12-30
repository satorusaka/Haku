import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

const nonceBytes = 12
const tagBytes = 16
const credentialMaxBytes = 4096 * 4
const purpose = 'haku:v1:integration-credential'

export function integrationCredentialCipher(primaryKey: Buffer) {
  if (primaryKey.length !== 32) throw new Error('The Haku encryption key must be 32 bytes.')
  const key = Buffer.from(hkdfSync('sha256', primaryKey, Buffer.alloc(0), purpose, 32))
  // A connection's extension settings are sealed apart from its token, so one envelope can't stand in for the other.
  const associatedData = (integrationId: string, scope?: 'settings') => Buffer.from(`${purpose}:${integrationId}${scope ? ':' + scope : ''}:v1`)
  return {
    seal(integrationId: string, credential: string, scope?: 'settings') {
      if (!credential || Buffer.byteLength(credential) > credentialMaxBytes) throw new Error('Invalid integration credential length.')
      const nonce = randomBytes(nonceBytes)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(associatedData(integrationId, scope))
      const encrypted = Buffer.concat([cipher.update(credential, 'utf8'), cipher.final()])
      return 'v1.' + Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
    },
    open(integrationId: string, envelope: string, scope?: 'settings') {
      if (envelope.length > 21900 || !/^v1\.[\w-]+$/.test(envelope)) throw new Error('Invalid integration credential envelope.')
      const raw = Buffer.from(envelope.slice(3), 'base64url')
      if (raw.length <= nonceBytes + tagBytes || raw.length > nonceBytes + tagBytes + credentialMaxBytes) {
        throw new Error('Invalid integration credential envelope.')
      }
      const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, nonceBytes))
      cipher.setAAD(associatedData(integrationId, scope))
      cipher.setAuthTag(raw.subarray(nonceBytes, nonceBytes + tagBytes))
      return Buffer.concat([cipher.update(raw.subarray(nonceBytes + tagBytes)), cipher.final()]).toString('utf8')
    },
  }
}

const githubPurpose = 'haku:v1:github-account-token'

/** Seals the token of the GitHub account the Owner connected (HAK-375), apart from every integration's secrets. */
export function githubTokenCipher(primaryKey: Buffer) {
  if (primaryKey.length !== 32) throw new Error('The Haku encryption key must be 32 bytes.')
  const key = Buffer.from(hkdfSync('sha256', primaryKey, Buffer.alloc(0), githubPurpose, 32))
  // The refresh token is sealed apart from the token, so one envelope can't stand in for the other.
  const associatedData = (scope?: 'refresh') => Buffer.from(githubPurpose + (scope ? ':' + scope : '') + ':v1')
  return {
    seal(token: string, scope?: 'refresh') {
      if (!token || Buffer.byteLength(token) > credentialMaxBytes) throw new Error('Invalid GitHub token length.')
      const nonce = randomBytes(nonceBytes)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(associatedData(scope))
      const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
      return 'v1.' + Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
    },
    open(envelope: string, scope?: 'refresh') {
      if (envelope.length > 21900 || !/^v1\.[\w-]+$/.test(envelope)) throw new Error('Invalid GitHub token envelope.')
      const raw = Buffer.from(envelope.slice(3), 'base64url')
      if (raw.length <= nonceBytes + tagBytes) throw new Error('Invalid GitHub token envelope.')
      const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, nonceBytes))
      cipher.setAAD(associatedData(scope))
      cipher.setAuthTag(raw.subarray(nonceBytes, nonceBytes + tagBytes))
      return Buffer.concat([cipher.update(raw.subarray(nonceBytes + tagBytes)), cipher.final()]).toString('utf8')
    },
  }
}
