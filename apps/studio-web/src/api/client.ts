import { api, apiNoContent, apiV1, RequestError } from "@haku/browser"
import type { CalendarColor } from "@haku/contracts/widgets"
import type { LabelledPick, V1IntegrationProvider, V1RuntimeSnapshot } from "@haku/contracts"
import {
  v1AboutSchema,
  v1AboutReleasesSchema,
  v1IntegrationAddressAccountSchema,
  v1IntegrationAddressCheckSchema,
  v1IntegrationAddressTestSchema,
  v1IntegrationSettingOptionsSchema,
  v1AccountSchema,
  v1AccountPageSchema,
  v1AuthStateSchema,
  photoPageSchema,
  photoPreviewSchema,
  photoSourceListSchema,
  v1BackgroundImagePageSchema,
  v1BackgroundImageSchema,
  v1BackgroundImageUsageSchema,
  v1DisplayDraftSchema,
  v1DisplaySettingsDocumentSchema,
  v1HouseholdSchema,
  v1HouseholdDefaultsDocumentSchema,
  type V1HouseholdDefaults,
  type V1DisplaySettings,
  type V1HouseholdFormats,
  type V1HouseholdLocation,
  v1InstalledWidgetPageSchema,
  v1WidgetIntegrationListSchema,
  v1WidgetVersionSchema, v1CapabilityListSchema,
  type V1DraftParking,
  v1DisplayPageSchema,
  v1DisplayRevisionSchema,
  v1DisplayRevisionPageSchema,
  v1DisplaySummarySchema,
  v1IntegrationImpactSchema,
  v1IntegrationPageSchema,
  v1IntegrationProviderListSchema,
  v1IntegrationReplacementPlanSchema,
  v1IntegrationReplacementSchema,
  v1IntegrationReplacementUndoSchema,
  v1IntegrationConnectionSchema,
  v1IntegrationRuntimeSchema,
  v1IntegrationRuntimeLocationSchema,
  v1IntegrationAccessSchema,
  v1IntegrationSignInSchema,
  v1IntegrationSignInResponseSchema,
  v1IntegrationSignInStartSchema,
  v1IntegrationRuntimeCertificatePageSchema,
  v1IntegrationSchema,
  v1IntegrationTestSchema,
  v1IntegrationWriteImpactPageSchema,
  v1InvitationSchema,
  v1OidcRedirectSchema,
  v1PendingInvitationPageSchema,
  v1OwnerAuditPageSchema,
  v1OwnerDisplayLiveSchema,
  v1OwnerOverviewSchema,
  v1PairingPageSchema,
  v1DisplayRequestListSchema,
  v1DisplayRequestApprovedSchema,
  v1DisplayScreenSchema,
  parseNotificationFeed,
  type V1DisplayRequestApprove,
  v1LargestResourcePage, v1LargestWidgetPage, v1ResourcePageSchema,
  v1SessionListSchema,
  v1SpaceMemberPageSchema,
  v1SpaceResourcePageSchema,
  v1ResourceEnablementSchema,
  v1ResourceColorSchema,
  v1SpacePageSchema,
  v1SpaceSchema,
  v1DisplayActivityPageSchema, v1DisplayReloadSchema,
} from "@haku/contracts"

// Studio talks only to the Server v1 API (docs/proposals/server-v1/openapi.json). Every response is
// validated with the shared schemas in @haku/contracts; a mismatch surfaces as INCOMPATIBLE_SERVER.

export type AuthState = ReturnType<typeof v1AuthStateSchema.parse>
export type Account = ReturnType<typeof v1AccountSchema.parse>
export type HouseholdAccount = ReturnType<typeof v1AccountPageSchema.parse>["items"][number]
export type PendingInvitation = ReturnType<typeof v1PendingInvitationPageSchema.parse>["items"][number]
export type Space = ReturnType<typeof v1SpacePageSchema.parse>["items"][number]
export type Display = ReturnType<typeof v1DisplaySummarySchema.parse>
export type Draft = ReturnType<typeof v1DisplayDraftSchema.parse>
export type Revision = ReturnType<typeof v1DisplayRevisionSchema.parse>
export type Pairing = ReturnType<typeof v1PairingPageSchema.parse>["items"][number]
export type DisplayRequest = ReturnType<typeof v1DisplayRequestListSchema.parse>["items"][number]
export type DisplayScreen = ReturnType<typeof v1DisplayScreenSchema.parse>
export type NotificationFeed = ReturnType<typeof parseNotificationFeed>
export type Configuration = Draft["configuration"]
export type Integration = ReturnType<typeof v1IntegrationSchema.parse>
export type IntegrationRuntime = ReturnType<typeof v1IntegrationRuntimeSchema.parse>
export type IntegrationSignIn = NonNullable<ReturnType<typeof v1IntegrationSignInSchema.parse>>
export type IntegrationAccess = ReturnType<typeof v1IntegrationAccessSchema.parse>
export type IntegrationResource = ReturnType<typeof v1ResourcePageSchema.parse>["items"][number]
export type SpaceResource = ReturnType<typeof v1SpaceResourcePageSchema.parse>["items"][number]
export type BackgroundImage = ReturnType<typeof v1BackgroundImageSchema.parse>
export type BackgroundImageUsage = ReturnType<typeof v1BackgroundImageUsageSchema.parse>
export type DisplaySettingsDocument = ReturnType<typeof v1DisplaySettingsDocumentSchema.parse>
export type Household = ReturnType<typeof v1HouseholdSchema.parse>
/** What the Owner can connect: how it looks, where it connects, how it signs in and what it asks for (HAK-517). */
export type IntegrationProvider = V1IntegrationProvider
export type ConnectionKind = IntegrationProvider["kind"]
/** extensionId links an extension connection to the installed extension whose capabilities it provides (ADR-031). */
export type ConnectionConfig = {
  /** Left out for a connection that runs extension code on the server: it has no token. */
  kind: ConnectionKind; name: string; endpoint: string; credential?: string; extensionId?: string | null
  /** Values for the settings the linked extension declares, such as a service's API key. */
  settings?: Record<string, string>
}

type Page<T> = { items: T[]; nextCursor: string | null }

const path = (...parts: string[]) => parts.map(encodeURIComponent).join("/")
const integrationPath = (id: string) => `/integrations/${path(id)}`

/** Reads every page of a cursor-paginated list. A repeated cursor means an incompatible server. */
async function all<T>(list: string, schema: { parse(value: unknown): Page<T> }, signal?: AbortSignal, limit?: number): Promise<T[]> {
  const base = limit ? `${list}${list.includes("?") ? "&" : "?"}limit=${limit}` : list
  const rows: T[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  do {
    const query: string = cursor ? `${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}` : ""
    const page: Page<T> = await apiV1(base + query, schema, { signal })
    rows.push(...page.items)
    cursor = page.nextCursor
    if (cursor !== null) {
      if (seen.has(cursor)) {
        throw new RequestError(426, { code: "INCOMPATIBLE_SERVER", message: "Reload Studio to update the Haku client." })
      }
      seen.add(cursor)
    }
  } while (cursor !== null)
  return rows
}

export const studioApi = {
  authState: (signal?: AbortSignal) => apiV1("/auth/state", v1AuthStateSchema, { signal }),
  signIn: (username: string, password: string) =>
    apiV1("/auth/session", v1AccountSchema, { method: "POST", body: { username, password } }),
  signOut: () => api<void>("/auth/session", { method: "DELETE" }),
  bootstrapOwner: (code: string, username: string, password: string) =>
    apiV1("/auth/bootstrap", v1AccountSchema, { method: "POST", body: { code, username, password } }),
  /** Puts a setup code that works in the server's log. */
  printSetupCode: () => apiNoContent("/auth/bootstrap/code", { method: "POST" }),
  /** Owner only. Ends the guided first-time setup. */
  finishSetup: () => apiNoContent("/setup/finish", { method: "POST" }),
  startOidc: () => apiV1("/auth/oidc/start", v1OidcRedirectSchema, { method: "POST", body: { intent: "sign-in" } }),
  linkOidc: (password: string) => apiV1("/auth/oidc/start", v1OidcRedirectSchema, { method: "POST", body: { intent: "link", password } }),
  unlinkOidc: (password: string) => apiNoContent("/auth/oidc/unlink", { method: "POST", body: { password } }),
  sessions: (signal?: AbortSignal) => apiV1("/auth/sessions", v1SessionListSchema, { signal }),
  revokeSession: (id: string) => apiNoContent(`/auth/sessions/${path(id)}`, { method: "DELETE" }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiNoContent("/auth/password", { method: "PUT", body: { currentPassword, newPassword } }),

  spaces: (signal?: AbortSignal) => all("/spaces", v1SpacePageSchema, signal),
  createSpace: (name: string) => apiV1("/spaces", v1SpaceSchema, { method: "POST", body: { name } }),
  renameSpace: (id: string, name: string) => apiV1(`/spaces/${path(id)}`, v1SpaceSchema, { method: "PATCH", body: { name } }),
  archiveSpace: (id: string) => apiNoContent(`/spaces/${path(id)}`, { method: "DELETE" }),
  accounts: (signal?: AbortSignal) => all("/accounts", v1AccountPageSchema, signal),
  disableEditor: (id: string) => apiNoContent(`/accounts/${path(id)}`, { method: "DELETE" }),
  enableEditor: (id: string) => apiNoContent(`/accounts/${path(id)}/enable`, { method: "POST" }),
  pendingInvitations: (signal?: AbortSignal) => all("/invitations", v1PendingInvitationPageSchema, signal),
  createInvitation: (spaceIds: string[]) => apiV1("/invitations", v1InvitationSchema, { method: "POST", body: { spaceIds } }),
  revokeInvitation: (id: string) => apiNoContent(`/invitations/${path(id)}`, { method: "DELETE" }),
  redeemInvitation: (code: string, username: string, password: string) =>
    apiV1("/auth/invitations/redeem", v1AccountSchema, { method: "POST", body: { code, username, password } }),
  spaceMembers: (id: string, signal?: AbortSignal) => all(`/spaces/${path(id)}/members`, v1SpaceMemberPageSchema, signal),
  assignSpaceMember: (spaceId: string, userId: string) =>
    apiNoContent(`/spaces/${path(spaceId)}/members/${path(userId)}`, { method: "PUT" }),
  removeSpaceMember: (spaceId: string, userId: string) =>
    apiNoContent(`/spaces/${path(spaceId)}/members/${path(userId)}`, { method: "DELETE" }),
  displays: (spaceId: string, signal?: AbortSignal) => all(`/spaces/${path(spaceId)}/displays`, v1DisplayPageSchema, signal),
  createDisplay: (spaceId: string, name: string) =>
    apiV1(`/spaces/${path(spaceId)}/displays`, v1DisplaySummarySchema, { method: "POST", body: { name } }),
  display: (displayId: string, signal?: AbortSignal) => apiV1(`/displays/${path(displayId)}`, v1DisplaySummarySchema, { signal }),
  /** Owner only. Moves a display, its pages and its screen to another Space. */
  /** Owner only. Moving keeps the screen paired. */
  moveDisplay: (id: string, spaceId: string) => apiV1(`/displays/${path(id)}`, v1DisplaySummarySchema, { method: "PATCH", body: { spaceId } }),
  /** Owner only. Asks the paired screen to reload Haku over its stream; `delivered` 0 means it is offline. */
  reloadScreen: (id: string) => apiV1(`/displays/${path(id)}/reload`, v1DisplayReloadSchema, { method: "POST" }),
  /** Owner only. Audit entries that name the display, newest first, last 30 days. */
  displayActivity: (id: string, cursor: string | null, signal?: AbortSignal, limit = 20) => {
    const params = new URLSearchParams({ limit: String(limit) })
    if (cursor) params.set("cursor", cursor)
    return apiV1(`/displays/${path(id)}/activity?${params}`, v1DisplayActivityPageSchema, { signal })
  },
  renameDisplay: (id: string, name: string) => apiV1(`/displays/${path(id)}`, v1DisplaySummarySchema, { method: "PATCH", body: { name } }),
  retireDisplay: (id: string) => apiNoContent(`/displays/${path(id)}`, { method: "DELETE" }),
  draft: (displayId: string, signal?: AbortSignal) => apiV1(`/displays/${path(displayId)}/draft`, v1DisplayDraftSchema, { signal }),
  saveDraft: (displayId: string, expectedVersion: number, configuration: Configuration, parking: V1DraftParking) =>
    apiV1(`/displays/${path(displayId)}/draft`, v1DisplayDraftSchema, { method: "PUT", body: { expectedVersion, configuration, parking } }),
  widgets: (signal?: AbortSignal) => all("/widgets", v1InstalledWidgetPageSchema, signal, v1LargestWidgetPage),
  /** The connected integrations and what each can feed a widget, for the Add widgets picker's groups. */
  widgetIntegrations: async (signal?: AbortSignal) => (await apiV1("/widget-integrations", v1WidgetIntegrationListSchema, { signal })).items,
  /** The capabilities installed extensions define, for drawing their widgets (HAK-362). */
  capabilities: (signal?: AbortSignal) => apiV1("/capabilities", v1CapabilityListSchema, { signal }),
  widgetVersion: (id: string, version: string, signal?: AbortSignal) =>
    apiV1(`/widgets/${path(id)}/versions/${path(version)}`, v1WidgetVersionSchema, { signal }),
  publish: (displayId: string, expectedVersion: number, expectedRevisionId: string | null) =>
    apiV1(`/displays/${path(displayId)}/publications`, v1DisplayRevisionSchema, {
      method: "POST", body: { expectedVersion, expectedRevisionId },
    }),
  revision: (displayId: string, revisionId: string, signal?: AbortSignal) =>
    apiV1(`/displays/${path(displayId)}/publications/${path(revisionId)}`, v1DisplayRevisionSchema, { signal }),
  revisions: (id: string, signal?: AbortSignal) => all(`/displays/${path(id)}/publications`, v1DisplayRevisionPageSchema, signal),

  /** Settings stored on the server for each display (ADR-030), with its reported screen and appearance schedule. */
  displaySettings: (displayId: string, signal?: AbortSignal) =>
    apiV1(`/displays/${path(displayId)}/settings`, v1DisplaySettingsDocumentSchema, { signal }),
  saveDisplaySettings: (displayId: string, expectedVersion: number, settings: V1DisplaySettings) =>
    apiV1(`/displays/${path(displayId)}/settings`, v1DisplaySettingsDocumentSchema, { method: "PUT", body: { expectedVersion, settings } }),
  household: (signal?: AbortSignal) => apiV1("/household", v1HouseholdSchema, { signal }),
  /** Owner only. Sunrise and sunset for Automatic appearance come from this location (ADR-027). */
  setHouseholdLocation: (location: V1HouseholdLocation) => apiV1("/household/location", v1HouseholdSchema, { method: "PUT", body: location }),
  clearHouseholdLocation: () => apiV1("/household/location", v1HouseholdSchema, { method: "DELETE" }),
  setHouseholdTimeZone: (timeZone: string | null) => apiV1("/household/time-zone", v1HouseholdSchema, { method: "PUT", body: { timeZone } }),
  setHouseholdFormats: (formats: V1HouseholdFormats) => apiV1("/household/formats", v1HouseholdSchema, { method: "PUT", body: formats }),
  /** Owner only. Displays check the PIN themselves, so it works offline (ADR-029). */
  setHouseholdPin: (pin: string) => apiV1("/household/pin", v1HouseholdSchema, { method: "PUT", body: { pin } }),
  clearHouseholdPin: () => apiV1("/household/pin", v1HouseholdSchema, { method: "DELETE" }),
  /** The sources widgets that follow the household use (P-HAK-17). */
  householdDefaults: (signal?: AbortSignal) => apiV1("/household/defaults", v1HouseholdDefaultsDocumentSchema, { signal }),
  setHouseholdDefaults: (defaults: V1HouseholdDefaults) => apiV1("/household/defaults", v1HouseholdDefaultsDocumentSchema, { method: "PUT", body: defaults }),

  /** Uploaded background images, newest first (HAK-126). */
  backgroundImages: (signal?: AbortSignal) => all("/background-images", v1BackgroundImagePageSchema, signal),
  photoSources: async (signal?: AbortSignal) => (await apiV1("/photo-sources", photoSourceListSchema, { signal })).items,
  photoCollections: (integrationId: string, cursor: string | null, signal?: AbortSignal) =>
    apiV1(`/photo-sources/${path(integrationId)}/browse${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, photoPageSchema, { signal }),
  /** The photos of one collection, by the path it was listed with. */
  photosInside: (integrationId: string, collection: string, cursor: string | null, signal?: AbortSignal) =>
    apiV1(`/photo-sources/${path(integrationId)}/browse?${new URLSearchParams({ path: collection, ...(cursor ? { cursor } : {}) })}`, photoPageSchema, { signal }),
  searchPhotos: (integrationId: string, query: string, cursor: string | null, signal?: AbortSignal) =>
    apiV1(`/photo-sources/${path(integrationId)}/search?${new URLSearchParams({ query, ...(cursor ? { cursor } : {}) })}`, photoPageSchema, { signal }),
  photoPreview: (integrationId: string, picks: LabelledPick[], signal?: AbortSignal) =>
    apiV1(`/photo-sources/${path(integrationId)}/preview`, photoPreviewSchema, { method: "POST", body: { picks }, signal }),
  backgroundImageUsage: (signal?: AbortSignal) => apiV1("/background-images/usage", v1BackgroundImageUsageSchema, { signal }),
  /** JPEG, PNG, WebP or AVIF up to 20 MB. The server stores WebP renditions, not the original. */
  uploadBackgroundImage: (file: File, label: string) =>
    apiV1(`/background-images?label=${encodeURIComponent(label)}`, v1BackgroundImageSchema, { method: "POST", file }),
  /** Refused with IMAGE_IN_USE while a draft or a published revision shows the image. */
  deleteBackgroundImage: (id: string) => apiNoContent(`/background-images/${path(id)}`, { method: "DELETE" }),

  /** Owner only. */
  pairings: (displayId: string, signal?: AbortSignal) => all(`/displays/${path(displayId)}/pairings`, v1PairingPageSchema, signal),
  /** Owner only. The screen a display is paired with, what it shows and whether it is online; null with no screen. */
  displayScreen: (displayId: string, signal?: AbortSignal) => apiV1(`/displays/${path(displayId)}/screen`, v1DisplayScreenSchema, { signal }),
  /** Owner only. Revokes the selected browser's pairing. */
  revokePairing: (displayId: string, pairingId: string) =>
    apiNoContent(`/displays/${path(displayId)}/pairings/${path(pairingId)}`, { method: "DELETE" }),

  /** Owner only. Screens showing a code and waiting to be added, newest first (at most 20). */
  displayRequests: (signal?: AbortSignal) => apiV1("/display-requests", v1DisplayRequestListSchema, { signal }),
  /** Owner only. Adds the screen showing this code as a new display or onto an existing one; the screen then claims it. */
  approveDisplayRequest: (body: V1DisplayRequestApprove) =>
    apiV1("/display-requests/approve", v1DisplayRequestApprovedSchema, { method: "POST", body }),
  denyDisplayRequest: (requestId: string) => apiNoContent(`/display-requests/${path(requestId)}/deny`, { method: "POST" }),

  /** The tray's feed: display requests first, then newest first. Rows of kinds this Studio doesn't know are dropped. */
  notifications: (signal?: AbortSignal) => apiV1("/notifications", { parse: parseNotificationFeed }, { signal }),
  markNotificationsRead: (readThrough: string) => apiNoContent("/notifications/read", { method: "PUT", body: { readThrough } }),

  integrationProviders: async (signal?: AbortSignal) => (await apiV1("/integration-providers", v1IntegrationProviderListSchema, { signal })).items,
  /** What replacing a connection would touch, with matches once a replacement is chosen (HAK-518). */
  integrationReplacement: (id: string, target: string | null, signal?: AbortSignal) =>
    apiV1(`${integrationPath(id)}/replacement${target ? `?with=${encodeURIComponent(target)}` : ""}`, v1IntegrationReplacementPlanSchema, { signal }),
  replaceIntegration: (id: string, target: string, resources: { from: string; to: string }[]) =>
    apiV1(`${integrationPath(id)}/replacement`, v1IntegrationReplacementSchema, { method: "POST", body: { with: target, resources } }),
  undoIntegrationReplacement: (id: string) =>
    apiV1(`/integration-replacements/${path(id)}/undo`, v1IntegrationReplacementUndoSchema, { method: "POST" }),
  integrations: (signal?: AbortSignal) => all("/integrations", v1IntegrationPageSchema, signal),
  integration: (id: string, signal?: AbortSignal) => apiV1(integrationPath(id), v1IntegrationSchema, { signal }),
  integrationResources: (id: string, signal?: AbortSignal) => all(`${integrationPath(id)}/resources`, v1ResourcePageSchema, signal, v1LargestResourcePage),
  spaceResources: (id: string, signal?: AbortSignal) => all(`/spaces/${path(id)}/resources`, v1SpaceResourcePageSchema, signal, v1LargestResourcePage),
  /** The Space's resources with each capability's current report, for the editor's live preview. */
  spaceResourceValues: (id: string, signal?: AbortSignal) => all(`/spaces/${path(id)}/resources?values=true`, v1SpaceResourcePageSchema, signal, v1LargestResourcePage),
  /** Owner only. A disabled resource leaves every picker and shows as unavailable wherever it is published. */
  setResourceEnabled: (integrationId: string, resourceId: string, enabled: boolean) =>
    apiV1(`${integrationPath(integrationId)}/resources/${path(resourceId)}/enabled`, v1ResourceEnablementSchema, { method: "PUT", body: { enabled } }),
  /** Owner only. A calendar's colour in every widget that shows it (HAK-371); null leaves it automatic. */
  setResourceColor: (integrationId: string, resourceId: string, color: CalendarColor | null) =>
    apiV1(`${integrationPath(integrationId)}/resources/${path(resourceId)}/color`, v1ResourceColorSchema, { method: "PUT", body: { color } }),
  /** Tests an address typed for an extension's device setting, without saving it (HAK-233). */
  /** Tests the address the Owner typed for a provider that has one, before they sign in or enter a token. */
  testProviderAddress: ({ extensionId }: Pick<IntegrationProvider, "extensionId">, endpoint: string) =>
    apiV1("/integrations/address-test", v1IntegrationAddressTestSchema, { method: "POST", body: { extensionId, endpoint } }),
  testIntegrationAddress: (body: { extensionId: string; key: string; value: string }) =>
    apiV1("/integrations/address-test", v1IntegrationAddressTestSchema, { method: "POST", body }),
  /** Asks an extension's code what a pasted link is, without saving it (HAK-554). */
  checkIntegrationAddress: (body: { extensionId: string; key: string; url: string }) =>
    apiV1("/integrations/address-check", v1IntegrationAddressCheckSchema, { method: "POST", body }),
  /** Signs in to a calendar server and lists its calendars, without saving anything (HAK-557). */
  checkAddressAccount: (body: { extensionId: string; key: string; url: string; username: string; password: string } | { integrationId: string; key: string; account: string; password?: string }) =>
    apiV1("/integrations/address-account", v1IntegrationAddressAccountSchema, { method: "POST", body }),
  testIntegration: (body: ConnectionConfig) => apiV1("/integrations/test", v1IntegrationTestSchema, { method: "POST", body }),
  /** Connections start with device control on unless allowDeviceControl is false. */
  createIntegration: (body: Omit<ConnectionConfig, "name"> & { name?: string; allowDeviceControl: boolean }) => apiV1("/integrations", v1IntegrationSchema, { method: "POST", body }),
  reconnectIntegration: (id: string) => apiNoContent(`${integrationPath(id)}/reconnect`, { method: "POST" }),
  setIntegrationEnabled: (id: string, enabled: boolean) =>
    apiV1(`${integrationPath(id)}/enabled`, v1IntegrationSchema, { method: "PUT", body: { enabled } }),
  /** Owner only. The endpoint stays out of integration summaries, so the edit dialog reads it here. */
  integrationConnection: (id: string, signal?: AbortSignal) => apiV1(`${integrationPath(id)}/connection`, v1IntegrationConnectionSchema, { signal }),
  /** Owner only. Saves the Settings tab: plain changes apply to the running module, a new secret reconnects. */
  updateIntegrationSettings: (id: string, settings: Record<string, string>) =>
    apiV1(`${integrationPath(id)}/settings`, v1IntegrationSchema, { method: "PUT", body: { settings } }),
  /** Owner only. The running module's matches for what the Owner typed, in a field of a form or not, or for a form, with the unsaved plain values. */
  searchIntegrationSettingOptions: (id: string, key: string, request: { query: string; form?: string; field?: string } | { form?: string; fields: Record<string, string> }, settings: Record<string, string>, signal?: AbortSignal) =>
    apiV1(`${integrationPath(id)}/settings/${path(key)}/options`, v1IntegrationSettingOptionsSchema, { method: "POST", body: { ...request, settings }, signal }),
  /** Owner only. A runtime module's live counters and recent log lines; 404 for other connections. */
  integrationRuntime: (id: string, signal?: AbortSignal) => apiV1(`${integrationPath(id)}/runtime`, v1IntegrationRuntimeSchema, { signal }),
  /** Owner only. Gives the module an approximate location (about 1 km) when it asks for a precise one; it restarts. */
  /** Owner only. Trusts a local device's certificate for this connection, or forgets it with a null fingerprint; it restarts. */
  setIntegrationRuntimeCertificate: (id: string, origin: string, fingerprint: string | null) =>
    apiV1(`${integrationPath(id)}/runtime/certificates`, v1IntegrationRuntimeCertificatePageSchema, { method: "PUT", body: { origin, fingerprint } }),
  /** Signs in at a provider's address as a new connection: the login page there (HAK-510). */
  startNewIntegrationSignIn: (body: { extensionId: string; endpoint: string; name?: string; allowDeviceControl?: boolean }) =>
    apiV1("/integrations/sign-in", v1IntegrationSignInStartSchema, { method: "POST", body }),
  /** Owner only. How a connection signs in, and a device sign-in's code or outcome; null when it has none (HAK-510). */
  integrationSignIn: async (id: string, signal?: AbortSignal) =>
    (await apiV1(`${integrationPath(id)}/sign-in`, v1IntegrationSignInResponseSchema, { signal })).signIn,
  /** Owner only. Signs a connection in (again): the provider's page to go to, or a code to enter on the provider's site. */
  startIntegrationSignIn: (id: string, body: { endpoint?: string; name?: string } = {}) =>
    apiV1(`${integrationPath(id)}/sign-in`, v1IntegrationSignInStartSchema, { method: "POST", body }),
  revokeIntegrationSignIn: (id: string) => apiNoContent(`${integrationPath(id)}/sign-in`, { method: "DELETE" }),
  /** Owner only. What the Owner approved for a connection (HAK-511). */
  integrationAccess: (id: string, signal?: AbortSignal) => apiV1(`${integrationPath(id)}/access`, v1IntegrationAccessSchema, { signal }),
  setIntegrationRuntimeLocation: (id: string, approximate: boolean) =>
    apiV1(`${integrationPath(id)}/runtime/location`, v1IntegrationRuntimeLocationSchema, { method: "PUT", body: { approximate } }),
  /** Leave out the credential to keep the stored one. A new endpoint needs it again; a name-only change keeps the live connection. */
  updateIntegration: (id: string, body: { kind: ConnectionKind; name: string; endpoint: string; credential?: string; settings?: Record<string, string> }) =>
    apiV1(integrationPath(id), v1IntegrationSchema, { method: "PUT", body }),
  rotateIntegrationCredential: (id: string, credential: string) =>
    apiV1(`${integrationPath(id)}/credential`, v1IntegrationSchema, { method: "PUT", body: { credential } }),
  integrationImpact: (id: string, signal?: AbortSignal) => apiV1(`${integrationPath(id)}/impact`, v1IntegrationImpactSchema, { signal }),
  /** `allowRemoval` once the Owner saw what leaves their displays; without it, a connection in use is refused. */
  retireIntegration: (id: string, { allowRemoval = false } = {}) =>
    apiNoContent(integrationPath(id) + (allowRemoval ? "?allowRemoval=true" : ""), { method: "DELETE" }),
  about: (signal?: AbortSignal) => apiV1("/about", v1AboutSchema, { signal }),
  /** Haku's own releases, which the server reads from GitHub. */
  aboutReleases: (signal?: AbortSignal) => apiV1("/about/releases", v1AboutReleasesSchema, { signal }),
  ownerOverview: (range: "24h" | "7d" | "30d", signal?: AbortSignal) => apiV1(`/owner/overview?range=${range}`, v1OwnerOverviewSchema, { signal }),
  /** A display's revision with its live values. With the snapshot Studio has, the server leaves out that revision's widget packages. */
  ownerDisplayLive: async (displayId: string, known?: V1RuntimeSnapshot | null, signal?: AbortSignal): Promise<{ displayId: string; snapshot: V1RuntimeSnapshot | null }> => {
    const { snapshot } = await apiV1(`/owner/displays/${path(displayId)}/live${known ? `?known=${known.revisionId}` : ""}`, v1OwnerDisplayLiveSchema, { signal })
    return { displayId, snapshot: snapshot && { ...snapshot, definitions: snapshot.definitions ?? known!.definitions } }
  },
  /** The audit log, newest first; with target, only events that name that display, Space or other record. */
  ownerActivity: (cursor: string | null, signal?: AbortSignal) => {
    const params = new URLSearchParams({ limit: "20" })
    if (cursor) params.set("cursor", cursor)
    return apiV1(`/owner/audit?${params}`, v1OwnerAuditPageSchema, { signal })
  },
  integrationWriteImpact: (id: string, signal?: AbortSignal) => all(`${integrationPath(id)}/write-impact`, v1IntegrationWriteImpactPageSchema, signal),
  setIntegrationWritePolicy: (id: string, allowDeviceControl: boolean) =>
    apiV1(`${integrationPath(id)}/write-policy`, v1IntegrationSchema, { method: "PUT", body: { allowDeviceControl } }),
}

/** GET /health/ready: true when Haku owns its lock and can use the database. */
export async function serverReady(signal?: AbortSignal) {
  try {
    const response = await fetch("/health/ready", { cache: "no-store", signal })
    return response.ok
  } catch (error) {
    if (signal?.aborted) throw error
    return false
  }
}

/** The Owner's download of Haku's log, whole or for one integration. The browser saves it itself. */
export const logsUrl = (integrationId?: string) => `/api/v1/owner/logs${integrationId ? `?integrationId=${encodeURIComponent(integrationId)}` : ""}`

/** Where Studio loads a background image rendition from, for a screen of `size` device pixels, blurred by the server when asked. */
export const backgroundImageUrl = (imageId: string, size: { width: number; height: number }, blur = 0) =>
  `/api/v1/background-images/${encodeURIComponent(imageId)}/renditions/${size.width}?height=${size.height}${blur > 0 ? `&blur=${blur}` : ""}`

/** The one kiosk address every screen opens; the pairing cookie, not the URL, says which display it is. */
export const kioskUrl = () => new URL("/display", window.location.origin).href
/** The kiosk address to type into a screen. Browsers try HTTPS first, so a plain HTTP one keeps its `http://`. */
export const kioskAddress = () => kioskUrl().replace(/^https:\/\//, "")
