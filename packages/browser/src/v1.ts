import {
  v1AccountSchema, v1AuthStateSchema, v1CommandRequestSchema, v1CommandSchema, v1ManualNavigationSchema,
  v1OidcRedirectSchema, v1PairingSessionSchema, v1RuntimeSnapshotSchema, v1SpacePageSchema,
} from '@haku/contracts'
import type { V1CommandRequest, V1ManualNavigation } from '@haku/contracts'
import { api, apiV1 } from './index.ts'

export const studioV1 = {
  authState: (signal?: AbortSignal) => apiV1('/auth/state', v1AuthStateSchema, { signal }),
  bootstrap: (username: string, password: string, code: string) =>
    apiV1('/auth/bootstrap', v1AccountSchema, { method: 'POST', body: { username, password, code } }),
  signIn: (username: string, password: string) =>
    apiV1('/auth/session', v1AccountSchema, { method: 'POST', body: { username, password } }),
  signOut: () => api<void>('/auth/session', { method: 'DELETE' }),
  startOidc: (intent: { intent: 'sign-in' } | { intent: 'link'; password: string }) =>
    apiV1('/auth/oidc/start', v1OidcRedirectSchema, { method: 'POST', body: intent }),
  unlinkOidc: (password: string) => api<void>('/auth/oidc/unlink', { method: 'POST', body: { password } }),
  spaces: (cursor: string | null = null, signal?: AbortSignal) =>
    apiV1(cursor ? '/spaces?cursor=' + encodeURIComponent(cursor) : '/spaces', v1SpacePageSchema, { signal }),
}

export const displayV1 = {
  pair: (displayId: string, code: string) => apiV1('/pairings/redeem', v1PairingSessionSchema, { method: 'POST', body: { displayId, code } }),
  session: (signal?: AbortSignal) => apiV1('/runtime/session', v1PairingSessionSchema, { signal }),
  snapshot: (revisionId: string, signal?: AbortSignal) =>
    apiV1('/runtime/snapshot?revisionId=' + encodeURIComponent(revisionId), v1RuntimeSnapshotSchema, { signal }),
  sendCommand: (command: V1CommandRequest, signal?: AbortSignal) => apiV1('/runtime/commands', v1CommandSchema, {
    method: 'POST', body: v1CommandRequestSchema.parse(command), signal,
  }),
  command: (commandId: string, signal?: AbortSignal) =>
    apiV1('/runtime/commands/' + encodeURIComponent(commandId), v1CommandSchema, { signal }),
  navigate: (navigation: V1ManualNavigation, signal?: AbortSignal) =>
    api<void>('/runtime/navigation', { method: 'POST', body: v1ManualNavigationSchema.parse(navigation), signal }),
}

export { extensionsV1 } from './extensions-v1.ts'
export type { ExtensionConnection } from './extensions-v1.ts'
