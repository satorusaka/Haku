import {
  v1AccountSchema, v1AuthStateSchema, v1CommandRequestSchema, v1CommandSchema, v1ManualNavigationSchema,
  v1DisplaySettingsWriteSchema, v1LocalSettingsImportSchema, v1OidcRedirectSchema, v1PairingSessionSchema, v1RuntimeSettingsSchema,
  v1RuntimeSnapshotSchema, v1SpacePageSchema, v1CalibrationSchema, v1CalibrationRequestSchema, v1ViewportSchema,
  displayRequestSecretHeader, v1DisplayPresenceReportSchema, v1DisplayRequestCheckInSchema, v1DisplayRequestCreateSchema,
  v1DisplayRequestCreatedSchema, photoPlaylistSchema,
} from '@haku/contracts'
import type { PhotoSelection, V1CommandRequest, V1DisplayPresenceReport, V1DisplaySettings, V1ManualNavigation, V1ScreenReport } from '@haku/contracts'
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
  /** Device-first pairing (HAK-405): ask to be added, check in with the secret, then claim once approved. */
  requestPairing: (screen: V1ScreenReport, signal?: AbortSignal) => apiV1('/display-requests', v1DisplayRequestCreatedSchema, {
    method: 'POST', body: v1DisplayRequestCreateSchema.parse({ screen }), signal,
  }),
  checkIn: (secret: string, signal?: AbortSignal) =>
    apiV1('/display-requests/current', v1DisplayRequestCheckInSchema, { headers: { [displayRequestSecretHeader]: secret }, signal }),
  claim: (secret: string, signal?: AbortSignal) => apiV1('/display-requests/current/claim', v1PairingSessionSchema, {
    method: 'POST', headers: { [displayRequestSecretHeader]: secret }, signal,
  }),
  /** What this screen shows and is, for Studio's display overview (HAK-412). */
  reportPresence: (report: V1DisplayPresenceReport, signal?: AbortSignal) =>
    api<void>('/runtime/presence', { method: 'POST', body: v1DisplayPresenceReportSchema.parse(report), signal }),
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
  settings: (signal?: AbortSignal) => apiV1('/runtime/settings', v1RuntimeSettingsSchema, { signal }),
  saveSettings: (expectedVersion: number, settings: V1DisplaySettings) => apiV1('/runtime/settings', v1RuntimeSettingsSchema, {
    method: 'PUT', body: v1DisplaySettingsWriteSchema.parse({ expectedVersion, settings }),
  }),
  importSettings: (local: unknown) => apiV1('/runtime/settings/import', v1RuntimeSettingsSchema, {
    method: 'POST', body: v1LocalSettingsImportSchema.parse(local),
  }),
  reportViewport: (widthCssPx: number, heightCssPx: number) =>
    api<void>('/runtime/viewport', { method: 'POST', body: v1ViewportSchema.parse({ widthCssPx, heightCssPx }) }),
  /** Calibration (ADR-028): this screen's size becomes the draft's grid for its orientation. */
  calibrate: (widthCssPx: number, heightCssPx: number, layouts: 'switch' | 'add' = 'switch') => apiV1('/runtime/calibration', v1CalibrationSchema, {
    method: 'POST', body: v1CalibrationRequestSchema.parse({ widthCssPx, heightCssPx, layouts }),
  }),
  /** Unpairs this display from its settings page (ADR-029). */
  unpair: () => api<void>('/runtime/session', { method: 'DELETE' }),
  /** The address of a background image rendition this display's active revision shows, blurred by the server when asked. */
  imageUrl: (imageId: string, size: { width: number; height: number }, blur = 0) =>
    `/api/v1/runtime/background-images/${encodeURIComponent(imageId)}/renditions/${size.width}?height=${size.height}${blur > 0 ? `&blur=${blur}` : ''}`,
  /** The photos behind one of this display's Photos backgrounds, in the order they play. */
  photoPlaylist: (playlistId: string, order: PhotoSelection['order'], widgetId?: string, signal?: AbortSignal) =>
    apiV1(`/runtime/photo-playlists/${encodeURIComponent(playlistId)}?order=${order}${widgetId ? `&widget=${widgetId}` : ''}`, photoPlaylistSchema, { signal }),
  /** The address of a photo in one of those lists, at the size of this screen. */
  photoUrl: (photoId: string, size: { width: number; height: number }, blur = 0) =>
    `/api/v1/runtime/photos/${encodeURIComponent(photoId)}/renditions/${size.width}?height=${size.height}${blur > 0 ? `&blur=${blur}` : ''}`,
}

export { extensionsV1 } from './extensions-v1.ts'
