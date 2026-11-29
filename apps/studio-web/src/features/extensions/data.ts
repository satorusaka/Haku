import { extensionsV1, type ExtensionConnection } from "@haku/browser/v1"
import type {
  V1ExtensionPreview, V1ExtensionReleaseList, v1ExtensionBrowseSchema, v1ExtensionDetailSchema, v1ExtensionInstalledListSchema, v1ExtensionSourceSchema,
} from "@haku/contracts"
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { studioApi } from "@/api/client"

export type ExtensionPreview = V1ExtensionPreview
export type CatalogItem = ReturnType<typeof v1ExtensionBrowseSchema.parse>["items"][number]
export type CuratedStatus = ReturnType<typeof v1ExtensionBrowseSchema.parse>["curatedStatus"]
export type InstalledExtension = ReturnType<typeof v1ExtensionInstalledListSchema.parse>["items"][number]
export type ExtensionDetail = ReturnType<typeof v1ExtensionDetailSchema.parse>
export type ExtensionSource = ReturnType<typeof v1ExtensionSourceSchema.parse>
export type ReleaseSummary = V1ExtensionReleaseList["items"][number]
export type { ExtensionConnection }

export const extensionKeys = {
  all: ["extensions"] as const,
  catalog: ["extensions", "catalog"] as const,
  sources: ["extensions", "sources"] as const,
  installed: ["extensions", "installed"] as const,
  detail: (id: string) => ["extensions", "installed", id] as const,
  impact: (id: string) => ["extensions", "installed", id, "impact"] as const,
  releases: (repository: string) => ["extensions", "releases", repository] as const,
  preview: (repository: string, version: string | undefined) => ["extensions", "preview", repository, version ?? "latest"] as const,
  latest: (id: string) => ["extensions", "installed", id, "latest"] as const,
  connection: (id: string, integrationId: string) => ["extensions", "installed", id, "connections", integrationId] as const,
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

/** A repository's newest releases with compatibility (K11). The server caches GitHub's answer for five minutes. */
export const useReleases = (repository: string) => useQuery({
  queryKey: extensionKeys.releases(repository), retry: false, staleTime: 300_000,
  queryFn: ({ signal }) => extensionsV1.releases(repository, signal),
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

/** The latest GitHub release of an installed extension, verified. Kept for ten minutes; "Check for updates" refreshes it. */
export const useLatestRelease = (id: string) => useQuery({
  queryKey: extensionKeys.latest(id), retry: false, staleTime: 600_000,
  queryFn: ({ signal }) => extensionsV1.release(id, undefined, signal),
})

export const useExtensionConnection = (id: string | undefined, integrationId: string) => useQuery({
  queryKey: extensionKeys.connection(id ?? "", integrationId), enabled: Boolean(id),
  queryFn: ({ signal }) => extensionsV1.connection(id!, integrationId, signal),
})

/** Refreshes what an activation changes, including the published displays whose widgets moved to the new release. */
function refreshActivation(client: QueryClient) {
  return Promise.all([refreshExtensions(client), client.invalidateQueries({ queryKey: ["integrations"] })])
}

export function useUpdate(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ preview, expectedVersion }: { preview: ExtensionPreview; expectedVersion: string }) =>
      extensionsV1.update(id, preview, expectedVersion),
    onSettled: () => refreshActivation(client),
  })
}

export function useRollback(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (expectedVersion: string) => extensionsV1.rollback(id, expectedVersion),
    onSettled: () => refreshActivation(client),
  })
}

export function useRemove(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => extensionsV1.remove(id),
    onSuccess: () => refreshActivation(client),
  })
}

/** Widget keys and footprints that differ between two releases, for the update preview. */
export function releaseChanges(current: { key: string; title: string; layouts: { footprint: string }[] }[], next: typeof current) {
  const sizes = (widget: typeof current[number]) => widget.layouts.map(({ footprint }) => footprint === "full" ? "Full Page" : footprint.replace("x", "×"))
  const changes: string[] = []
  for (const widget of next) {
    const before = current.find(item => item.key === widget.key)
    if (!before) { changes.push(`Adds ${widget.title}`); continue }
    const added = sizes(widget).filter(size => !sizes(before).includes(size))
    const removed = sizes(before).filter(size => !sizes(widget).includes(size))
    if (added.length) changes.push(`${widget.title} adds ${added.join(", ")}`)
    if (removed.length) changes.push(`${widget.title} drops ${removed.join(", ")}`)
  }
  for (const widget of current) if (!next.some(item => item.key === widget.key)) changes.push(`Removes ${widget.title}`)
  return changes
}

/** Widget packages of an installed extension, read from this server's widget catalog by key. */
export function useInstalledWidgets(packageKey: string | undefined) {
  const list = useQuery({ queryKey: ["editor", "widgets"], queryFn: ({ signal }) => studioApi.widgets(signal), enabled: Boolean(packageKey) })
  const owned = (list.data ?? []).filter(widget => packageKey && widget.key.startsWith(packageKey + "."))
  const versions = useQueries({
    queries: owned.map(widget => ({
      queryKey: ["editor", "widgets", widget.id, widget.activeVersionId],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.widgetVersion(widget.id, widget.activeVersionId, signal),
      staleTime: Infinity,
    })),
  })
  if (!list.isSuccess || versions.some(version => !version.data)) return undefined
  return versions.map(version => version.data!.package)
}


/** The installed extension whose connector created an integration, if any. */
export function useExtensionForIntegration(integrationId: string, enabled: boolean) {
  const installed = useInstalledExtensions(enabled)
  const withConnector = (installed.data ?? []).filter(item => item.manifest.connector)
  const impacts = useQueries({
    queries: withConnector.map(item => ({
      queryKey: extensionKeys.impact(item.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => extensionsV1.impact(item.id, signal),
    })),
  })
  const index = impacts.findIndex(impact => impact.data?.connections.some(connection => connection.id === integrationId))
  return index < 0 ? undefined : withConnector[index]
}

export function useUpdateConnection(id: string, integrationId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (connection: ExtensionConnection) => extensionsV1.updateConnection(id, integrationId, connection),
    onSuccess: integration => {
      client.setQueryData(["integrations", integrationId], integration)
      void client.invalidateQueries({ queryKey: ["integrations"] })
      void client.invalidateQueries({ queryKey: extensionKeys.connection(id, integrationId) })
    },
  })
}
