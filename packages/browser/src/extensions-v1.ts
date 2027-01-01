import {
  v1ExtensionActivationSchema, v1ExtensionDetailSchema, v1ExtensionImpactSchema, v1ExtensionRemovalSchema, v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema, v1ExtensionPreviewSchema, v1ExtensionReleaseListSchema, v1ExtensionSummarySchema, v1ExtensionUpdateCheckSchema, v1ExtensionUpdateImpactSchema,
  v1ExtensionUpdateStateSchema, v1ExtensionHouseholdPolicySchema, v1ExtensionCommunitySchema, v1ExtensionDeveloperModeSchema, v1ExtensionTestBuildCheckSchema,
  v1ExtensionComputerFoundSchema, v1ExtensionComputerListSchema, v1ExtensionIconListSchema, v1ExtensionImageListSchema,
  v1ExtensionSourceListSchema, v1ExtensionSourceSchema, v1GitHubAccountSchema, v1GitHubDeviceFlowSchema, v1GitHubDeviceStatusSchema,
} from '@haku/contracts'
import type { V1ExtensionPreview, V1ExtensionTestBuildCheck } from '@haku/contracts'

type UpdatePolicy = 'automatic' | 'notify'
import { api, apiV1 } from './index.ts'

const base = '/extensions'
/** Browsers don't know the .haku type, so it's always sent as plain bytes. */
const bytes = (file: File) => new Blob([file], { type: 'application/octet-stream' })
const installedPath = (packageId: string) => base + '/installed/' + encodeURIComponent(packageId)

export const extensionsV1 = {
  /** `refresh` reads the catalog from GitHub again rather than what the server kept. */
  browse: (signal?: AbortSignal, refresh = false) => apiV1(base + '/catalog' + (refresh ? '?refresh=true' : ''), v1ExtensionBrowseSchema, { signal }),
  /** Turns the community catalog on. Off also hides Discover's offer of it (HAK-763). */
  setCommunity: (enabled: boolean, signal?: AbortSignal) =>
    apiV1(base + '/community', v1ExtensionCommunitySchema, { method: 'PUT', body: { enabled }, signal }),
  sources: (signal?: AbortSignal) => apiV1(base + '/sources', v1ExtensionSourceListSchema, { signal }),
  addSource: (url: string, signal?: AbortSignal) =>
    apiV1(base + '/sources', v1ExtensionSourceSchema, { method: 'POST', body: { url }, signal }),
  removeSource: (sourceId: string, signal?: AbortSignal) =>
    api<void>(base + '/sources/' + encodeURIComponent(sourceId), { method: 'DELETE', signal }),
  /** The connected GitHub account, if any (HAK-375). */
  github: (signal?: AbortSignal) => apiV1(base + '/github', v1GitHubAccountSchema, { signal }),
  /** Starts a GitHub device sign-in: a code for the Owner to enter on github.com. */
  connectGitHub: (signal?: AbortSignal) => apiV1(base + '/github/device', v1GitHubDeviceFlowSchema, { method: 'POST', signal }),
  /** Whether the code was approved yet; ask again after `interval` seconds while pending. */
  pollGitHub: (flowId: string, signal?: AbortSignal) =>
    apiV1(base + '/github/device/' + encodeURIComponent(flowId), v1GitHubDeviceStatusSchema, { method: 'POST', signal }),
  disconnectGitHub: (signal?: AbortSignal) => api<void>(base + '/github', { method: 'DELETE', signal }),
  preview(repository: string, version?: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ repository })
    if (version !== undefined) query.set('version', version)
    return apiV1(base + '/catalog/release?' + query, v1ExtensionPreviewSchema, { signal })
  },
  /** What Discover shows of a repository's recommended release: its manifest, widgets and capabilities. */
  summary: (repository: string, signal?: AbortSignal, refresh = false) =>
    apiV1(base + '/catalog/summary?' + new URLSearchParams({ repository, ...refresh && { refresh: 'true' } }), v1ExtensionSummarySchema, { signal }),
  releases: (repository: string, signal?: AbortSignal) =>
    apiV1(base + '/releases?' + new URLSearchParams({ repository }), v1ExtensionReleaseListSchema, { signal }),
  install(preview: V1ExtensionPreview, signal?: AbortSignal) {
    const { repository, version, githubId, commit, manifestDigest } = preview
    // The install preview's "Install and allow" is the Owner's consent to a runtime module's permissions.
    const allow = preview.manifest.runtime ? { allowRuntime: true as const } : {}
    return apiV1(base + '/installed', v1ExtensionActivationSchema, {
      method: 'POST', body: { repository, version, githubId, commit, manifestDigest, ...allow }, signal,
    })
  },
  installed: (signal?: AbortSignal) => apiV1(base + '/installed', v1ExtensionInstalledListSchema, { signal }),
  /** The icons installed extensions add, for the icon picker (doc 34). */
  icons: (signal?: AbortSignal) => apiV1(base + '/icons', v1ExtensionIconListSchema, { signal }),
  /** Where installed extensions' own images are (HAK-840). */
  images: (signal?: AbortSignal) => apiV1(base + '/images', v1ExtensionImageListSchema, { signal }),
  detail: (packageId: string, signal?: AbortSignal) => apiV1(installedPath(packageId), v1ExtensionDetailSchema, { signal }),
  impact: (packageId: string, signal?: AbortSignal) => apiV1(installedPath(packageId) + '/impact', v1ExtensionImpactSchema, { signal }),
  /** What removing it takes with it, for the Remove dialog. */
  removal: (packageId: string, signal?: AbortSignal) => apiV1(installedPath(packageId) + '/removal', v1ExtensionRemovalSchema, { signal }),
  /** Verifies a release of an installed extension. */
  release: (packageId: string, version: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/release?' + new URLSearchParams({ version }), v1ExtensionPreviewSchema, { signal }),
  /** The update an installed extension should take, verified, or null when it's current. */
  availableUpdate: (packageId: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/update', v1ExtensionUpdateCheckSchema, { signal }).then(result => result.update),
  /** What updating to `version` takes off displays, for the update dialog. */
  updateImpact: (packageId: string, version: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/update-impact?' + new URLSearchParams({ version }), v1ExtensionUpdateImpactSchema, { signal }),
  /** The Owner has seen `updateImpact`, so what can't stay may go. */
  update(packageId: string, preview: V1ExtensionPreview, expectedVersion: string, signal?: AbortSignal) {
    const { version, githubId, commit, manifestDigest } = preview
    return apiV1(installedPath(packageId) + '/release', v1ExtensionActivationSchema, {
      method: 'PUT', body: { version, githubId, commit, manifestDigest, expectedVersion, allowRemoval: true, ...(preview.runtimeWidening.length ? { allowRuntime: true as const } : {}) }, signal,
    })
  },
  rollback: (packageId: string, expectedVersion: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/rollback', v1ExtensionActivationSchema, { method: 'POST', body: { expectedVersion }, signal }),
  remove: (packageId: string, signal?: AbortSignal) => api<void>(installedPath(packageId), { method: 'DELETE', signal }),
  /** Whether unpublished extensions can be installed from files (HAK-600). */
  developerMode: (signal?: AbortSignal) => apiV1(base + '/developer-mode', v1ExtensionDeveloperModeSchema, { signal }),
  setDeveloperMode: (enabled: boolean, signal?: AbortSignal) =>
    apiV1(base + '/developer-mode', v1ExtensionDeveloperModeSchema, { method: 'PUT', body: { enabled }, signal }),
  /** Checks a .haku file and says what installing it would change. */
  checkTestBuild: (file: File, signal?: AbortSignal) =>
    apiV1(base + '/test-builds/check', v1ExtensionTestBuildCheckSchema, { method: 'POST', file: bytes(file), signal }),
  /** Sends the checked file again; the digest holds it to what the Owner saw. */
  installTestBuild(file: File, check: V1ExtensionTestBuildCheck, signal?: AbortSignal) {
    const query = new URLSearchParams({ file: file.name.slice(0, 120), manifestDigest: check.manifestDigest })
    if (check.runtimeWidening.length) query.set('allowRuntime', 'true')
    return apiV1(base + '/test-builds?' + query, v1ExtensionActivationSchema, { method: 'POST', file: bytes(file), signal })
  },
  /** Computers that send builds with `haku dev --server` (HAK-619). */
  computers: (signal?: AbortSignal) => apiV1(base + '/computers', v1ExtensionComputerListSchema, { signal }),
  /** The computer whose terminal shows this code. */
  findComputer: (code: string, signal?: AbortSignal) =>
    apiV1(base + '/computers/lookup', v1ExtensionComputerFoundSchema, { method: 'POST', body: { code }, signal }),
  approveComputer: (code: string, signal?: AbortSignal) => api<void>(base + '/computers/approve', { method: 'POST', body: { code }, signal }),
  removeComputer: (computerId: string, signal?: AbortSignal) =>
    api<void>(base + '/computers/' + encodeURIComponent(computerId), { method: 'DELETE', signal }),
  /** What installing the build that waits would change. */
  computerBuild: (computerId: string, signal?: AbortSignal) =>
    apiV1(base + '/computers/' + encodeURIComponent(computerId) + '/build', v1ExtensionTestBuildCheckSchema, { signal }),
  /** Installs it with the access it asks for; the digest holds it to what the Owner saw. */
  installComputerBuild: (computerId: string, check: V1ExtensionTestBuildCheck, signal?: AbortSignal) =>
    apiV1(base + '/computers/' + encodeURIComponent(computerId) + '/build', v1ExtensionActivationSchema, {
      method: 'POST', body: { manifestDigest: check.manifestDigest }, signal,
    }),
  /** The household's rule for extension updates: apply safe ones on their own, or only tell the Owner. */
  updatePolicy: (signal?: AbortSignal) => apiV1(base + '/update-policy', v1ExtensionHouseholdPolicySchema, { signal }),
  setUpdatePolicy: (policy: UpdatePolicy, signal?: AbortSignal) =>
    apiV1(base + '/update-policy', v1ExtensionHouseholdPolicySchema, { method: 'PUT', body: { policy }, signal }),
  /** One extension's own rule; null follows the household's. */
  setExtensionUpdatePolicy: (packageId: string, policy: UpdatePolicy | null, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/update-policy', v1ExtensionUpdateStateSchema, { method: 'PUT', body: { policy }, signal }),
  /** Looks for an update now, as the daily check does. */
  checkForUpdate: (packageId: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/check', v1ExtensionUpdateStateSchema, { method: 'POST', signal }),
  skipVersion: (packageId: string, version: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/skips', v1ExtensionUpdateStateSchema, { method: 'POST', body: { version }, signal }),
  unskipVersion: (packageId: string, version: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/skips/' + encodeURIComponent(version), v1ExtensionUpdateStateSchema, { method: 'DELETE', signal }),
}
