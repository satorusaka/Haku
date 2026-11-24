import {
  v1ExtensionActivationSchema, v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema, v1ExtensionPreviewSchema,
  v1ExtensionSourceListSchema, v1ExtensionSourceSchema,
} from '@haku/contracts'
import type { V1ExtensionPreview } from '@haku/contracts'
import { api, apiV1 } from './index.ts'

const base = '/extensions'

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
  install(preview: V1ExtensionPreview, signal?: AbortSignal) {
    const { repository, version, githubId, commit, manifestDigest } = preview
    return apiV1(base + '/installed', v1ExtensionActivationSchema, {
      method: 'POST', body: { repository, version, githubId, commit, manifestDigest }, signal,
    })
  },
  installed: (signal?: AbortSignal) => apiV1(base + '/installed', v1ExtensionInstalledListSchema, { signal }),
}
