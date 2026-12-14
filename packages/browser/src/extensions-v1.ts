import {
  v1ExtensionActivationSchema, v1ExtensionConnectionSchema, v1ExtensionConnectionTestSchema, v1ExtensionDetailSchema, v1ExtensionImpactSchema, v1IntegrationSchema, v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema, v1ExtensionPreviewSchema, v1ExtensionReleaseListSchema,
  v1ExtensionSourceListSchema, v1ExtensionSourceSchema,
} from '@haku/contracts'
import type { V1ExtensionPreview } from '@haku/contracts'
import { api, apiV1 } from './index.ts'

const base = '/extensions'
const installedPath = (packageId: string) => base + '/installed/' + encodeURIComponent(packageId)

/** A connection to an installed extension's JSON connector. The token is sent once and never returned. */
export type ExtensionConnection = { name: string; endpoint: string; token?: string; allowPrivateEndpoint: boolean }

export const extensionsV1 = {
  browse: (signal?: AbortSignal) => apiV1(base + '/catalog', v1ExtensionBrowseSchema, { signal }),
  sources: (signal?: AbortSignal) => apiV1(base + '/sources', v1ExtensionSourceListSchema, { signal }),
  addSource: (url: string, signal?: AbortSignal) =>
    apiV1(base + '/sources', v1ExtensionSourceSchema, { method: 'POST', body: { url }, signal }),
  removeSource: (sourceId: string, signal?: AbortSignal) =>
    api<void>(base + '/sources/' + encodeURIComponent(sourceId), { method: 'DELETE', signal }),
  preview(repository: string, version?: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ repository })
    if (version !== undefined) query.set('version', version)
    return apiV1(base + '/catalog/release?' + query, v1ExtensionPreviewSchema, { signal })
  },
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
  detail: (packageId: string, signal?: AbortSignal) => apiV1(installedPath(packageId), v1ExtensionDetailSchema, { signal }),
  impact: (packageId: string, signal?: AbortSignal) => apiV1(installedPath(packageId) + '/impact', v1ExtensionImpactSchema, { signal }),
  testConnection: (packageId: string, connection: ExtensionConnection, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/connections/test', v1ExtensionConnectionTestSchema, { method: 'POST', body: connection, signal }),
  /** Tests, then adds. Left out, the name is what the connector reads, such as "Media disk". */
  connect: (packageId: string, connection: Omit<ExtensionConnection, 'name'> & { name?: string }, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/connections', v1IntegrationSchema, { method: 'POST', body: connection, signal }),
  connection: (packageId: string, integrationId: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/connections/' + encodeURIComponent(integrationId), v1ExtensionConnectionSchema, { signal }),
  /** Changes a connection's name or token. Its address and private-network setting identify the provider and can't change. */
  updateConnection: (packageId: string, integrationId: string, connection: ExtensionConnection, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/connections/' + encodeURIComponent(integrationId), v1IntegrationSchema, { method: 'PUT', body: connection, signal }),
  /** Verifies a release of an installed extension; without a version, its latest GitHub release. */
  release(packageId: string, version?: string, signal?: AbortSignal) {
    const query = version === undefined ? '' : '?' + new URLSearchParams({ version })
    return apiV1(installedPath(packageId) + '/release' + query, v1ExtensionPreviewSchema, { signal })
  },
  update(packageId: string, preview: V1ExtensionPreview, expectedVersion: string, signal?: AbortSignal) {
    const { version, githubId, commit, manifestDigest } = preview
    return apiV1(installedPath(packageId) + '/release', v1ExtensionActivationSchema, {
      method: 'PUT', body: { version, githubId, commit, manifestDigest, expectedVersion, ...(preview.runtimeWidening.length ? { allowRuntime: true as const } : {}) }, signal,
    })
  },
  rollback: (packageId: string, expectedVersion: string, signal?: AbortSignal) =>
    apiV1(installedPath(packageId) + '/rollback', v1ExtensionActivationSchema, { method: 'POST', body: { expectedVersion }, signal }),
  remove: (packageId: string, signal?: AbortSignal) => api<void>(installedPath(packageId), { method: 'DELETE', signal }),
}
