import { extensionsV1, type ExtensionConnection } from "@haku/browser/v1"
import type {
  V1ExtensionPreview, v1ExtensionBrowseSchema, v1ExtensionDetailSchema, v1ExtensionInstalledListSchema, v1ExtensionSourceSchema,
} from "@haku/contracts"
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

export type ExtensionPreview = V1ExtensionPreview
export type CatalogItem = ReturnType<typeof v1ExtensionBrowseSchema.parse>["items"][number]
export type CuratedStatus = ReturnType<typeof v1ExtensionBrowseSchema.parse>["curatedStatus"]
export type InstalledExtension = ReturnType<typeof v1ExtensionInstalledListSchema.parse>["items"][number]
export type ExtensionDetail = ReturnType<typeof v1ExtensionDetailSchema.parse>
export type ExtensionSource = ReturnType<typeof v1ExtensionSourceSchema.parse>
export type { ExtensionConnection }

export const extensionKeys = {
  all: ["extensions"] as const,
  catalog: ["extensions", "catalog"] as const,
  sources: ["extensions", "sources"] as const,
  installed: ["extensions", "installed"] as const,
  detail: (id: string) => ["extensions", "installed", id] as const,
  impact: (id: string) => ["extensions", "installed", id, "impact"] as const,
  preview: (repository: string, version: string | undefined) => ["extensions", "preview", repository, version ?? "latest"] as const,
}

/** The route for a repository's extension page, such as /extensions/example-public/haku-sample-temperature. */
export const extensionPath = (repository: string, version?: string) =>
  `/extensions/${repository}${version ? `?version=${encodeURIComponent(version)}` : ""}`

export const useCatalog = () => useQuery({ queryKey: extensionKeys.catalog, queryFn: ({ signal }) => extensionsV1.browse(signal) })
export const useSources = () => useQuery({ queryKey: extensionKeys.sources, queryFn: ({ signal }) => extensionsV1.sources(signal).then(page => page.items) })
export const useInstalledExtensions = (enabled = true) => useQuery({
  queryKey: extensionKeys.installed, enabled, queryFn: ({ signal }) => extensionsV1.installed(signal).then(page => page.items),
})
export const useExtensionDetail = (id: string | undefined) => useQuery({
  queryKey: extensionKeys.detail(id ?? ""), enabled: Boolean(id), queryFn: ({ signal }) => extensionsV1.detail(id!, signal),
})
export const useExtensionImpact = (id: string) => useQuery({
  queryKey: extensionKeys.impact(id), queryFn: ({ signal }) => extensionsV1.impact(id, signal),
})
/** Verifies a release on GitHub. Failed checks are answers, not outages, so they aren't retried. */
export const useReleasePreview = (repository: string, version: string | undefined, enabled = true) => useQuery({
  queryKey: extensionKeys.preview(repository, version), retry: false, staleTime: 60_000, enabled,
  queryFn: ({ signal }) => extensionsV1.preview(repository, version, signal),
})

/** Refreshes everything an installed extension changes: its lists, the editor's widget catalog and connector choices. */
export function refreshExtensions(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: extensionKeys.all }),
    client.invalidateQueries({ queryKey: ["editor", "widgets"] }),
  ])
}

export function useAddSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (url: string) => extensionsV1.addSource(url),
    onSuccess: () => refreshExtensions(client),
  })
}

export function useRemoveSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => extensionsV1.removeSource(id),
    onSuccess: () => refreshExtensions(client),
  })
}

export function useInstall() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (preview: ExtensionPreview) => extensionsV1.install(preview),
    onSuccess: () => refreshExtensions(client),
  })
}

/** Short digest for display: sha256:9f2c…41ab. */
export const shortDigest = (digest: string) => `sha256:${digest.slice(0, 4)}…${digest.slice(-4)}`

export function contentsLabel(widgetCount: number, hasConnector: boolean) {
  const parts = [hasConnector && "1 integration", widgetCount && `${widgetCount} ${widgetCount === 1 ? "widget" : "widgets"}`].filter(Boolean)
  return parts.join(" · ") || "Nothing"
}
