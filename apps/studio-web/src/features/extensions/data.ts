import { RequestError } from "@haku/browser"
import { extensionsV1 } from "@haku/browser/v1"
import type {
  V1ExtensionComputer, V1ExtensionManifest, V1ExtensionOrigin, V1ExtensionPreview, V1ExtensionRemoval, V1ExtensionUpdateImpact, V1ExtensionReleaseList, V1ExtensionTestBuildCheck, V1ExtensionSummary, v1ExtensionBrowseSchema, v1ExtensionDetailSchema, v1ExtensionInstalledListSchema, v1ExtensionSourceSchema,
} from "@haku/contracts"
import { queryOptions, skipToken, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { widgetFootprint, widgetFootprintCovers, widgetFootprintEntries, widgetFootprintLabel, widgetFootprintSizes, type WidgetManifest } from "@haku/contracts/widgets"
import { studioApi } from "@/api/client"

export type ExtensionPreview = V1ExtensionPreview
export type ExtensionRemoval = V1ExtensionRemoval
export type UpdateImpact = V1ExtensionUpdateImpact
export type ExtensionSummary = V1ExtensionSummary
export type CatalogItem = ReturnType<typeof v1ExtensionBrowseSchema.parse>["items"][number]
export type CatalogStatus = ReturnType<typeof v1ExtensionBrowseSchema.parse>["officialStatus"]
export type InstalledExtension = ReturnType<typeof v1ExtensionInstalledListSchema.parse>["items"][number]
export type ExtensionDetail = ReturnType<typeof v1ExtensionDetailSchema.parse>
export type ExtensionSource = ReturnType<typeof v1ExtensionSourceSchema.parse>
export type ReleaseSummary = V1ExtensionReleaseList["items"][number]

/** Where an extension comes from, as Studio names it. */
export const originLabels: Record<V1ExtensionOrigin, string> = { official: "Official", community: "Community", own: "Yours" }
export const sourceLabels: Record<V1ExtensionOrigin, string> = { official: "Official catalog", community: "Community catalog", own: "Your repository" }

export const extensionKeys = {
  all: ["extensions"] as const,
  catalog: ["extensions", "catalog"] as const,
  sources: ["extensions", "sources"] as const,
  installed: ["extensions", "installed"] as const,
  detail: (id: string) => ["extensions", "installed", id] as const,
  impact: (id: string) => ["extensions", "installed", id, "impact"] as const,
  removal: (id: string) => ["extensions", "installed", id, "removal"] as const,
  releases: (repository: string) => ["extensions", "releases", repository] as const,
  preview: (repository: string, version: string | undefined) => ["extensions", "preview", repository, version ?? "latest"] as const,
  summary: (repository: string) => ["extensions", "summary", repository] as const,
  update: (id: string) => ["extensions", "installed", id, "update"] as const,
  updateImpact: (id: string, version: string | undefined) => ["extensions", "installed", id, "update-impact", version] as const,
  github: ["extensions", "github"] as const,
  updatePolicy: ["extensions", "update-policy"] as const,
  developerMode: ["extensions", "developer-mode"] as const,
  computers: ["extensions", "computers"] as const,
  computerBuild: (id: string) => ["extensions", "computers", id, "build"] as const,
  computerCode: (code: string) => ["extensions", "computer-code", code] as const,
}

/** The route for a repository's extension page, such as /extensions/example-public/haku-sample-temperature. */
export const extensionPath = (repository: string, version?: string) =>
  `/extensions/${repository}${version ? `?version=${encodeURIComponent(version)}` : ""}`

export const useCatalog = () => useQuery({ queryKey: extensionKeys.catalog, queryFn: ({ signal }) => extensionsV1.browse(signal) })
export const useSources = () => useQuery({ queryKey: extensionKeys.sources, queryFn: ({ signal }) => extensionsV1.sources(signal).then(page => page.items) })
export const useInstalledExtensions = (enabled = true) => useQuery({
  queryKey: extensionKeys.installed, enabled, queryFn: ({ signal }) => extensionsV1.installed(signal).then(page => page.items),
})
/** An extension's name as the installed list or the catalog has it. */
export const listedExtensionTitle = (client: QueryClient, repository: string) =>
  client.getQueryData<InstalledExtension[]>(extensionKeys.installed)?.find(item => item.repository === repository)?.manifest.title
  ?? client.getQueryData<{ items: CatalogItem[] }>(extensionKeys.catalog)?.items.find(item => item.repository === repository)?.title
export const useExtensionDetail = (id: string | undefined) => useQuery({
  queryKey: extensionKeys.detail(id ?? ""), enabled: Boolean(id), queryFn: ({ signal }) => extensionsV1.detail(id!, signal),
})
export const useExtensionImpact = (id: string) => useQuery({
  queryKey: extensionKeys.impact(id), queryFn: ({ signal }) => extensionsV1.impact(id, signal),
})
/** What removing it takes with it (HAK-643), read fresh each time the Owner asks. */
export const useExtensionRemoval = (id: string, enabled: boolean) => useQuery({
  queryKey: extensionKeys.removal(id), enabled, staleTime: 0, gcTime: 0, queryFn: ({ signal }) => extensionsV1.removal(id, signal),
})
/** Verifies a release on GitHub. Failed checks are answers, not outages, so they aren't retried. */
export const useReleasePreview = (repository: string, version: string | undefined, enabled = true) => useQuery({
  queryKey: extensionKeys.preview(repository, version), retry: false, staleTime: 60_000, enabled,
  queryFn: ({ signal }) => extensionsV1.preview(repository, version, signal),
})

/** A repository's newest releases with compatibility (K11). The server answers from what it read before and says when that changed. */
export const useReleases = (repository: string) => useQuery({
  queryKey: extensionKeys.releases(repository), retry: false, staleTime: 300_000,
  queryFn: ({ signal }) => oneAtATime(() => extensionsV1.releases(repository, signal)),
})

/** Refreshes everything an installed extension changes: its lists, the editor's widget catalog and connector choices. */
export function refreshExtensions(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: extensionKeys.all }),
    client.invalidateQueries({ queryKey: ["editor", "widgets"] }),
    client.invalidateQueries({ queryKey: ["editor", "capabilities"] }),
  ])
}

const justAddedKey = ["extensions-just-added"] as const
const noneAdded: string[] = []
/** The repositories added since Studio loaded, newest first (HAK-657). Every add gives a new list, also of one that's in it. */
export const useJustAdded = () => useQuery<string[]>({ queryKey: justAddedKey, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity }).data ?? noneAdded

export function useAddSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (url: string) => extensionsV1.addSource(url),
    onSuccess: ({ repository }) => {
      client.setQueryData<string[]>(justAddedKey, (added = noneAdded) => [repository, ...added.filter(item => item !== repository)])
      return refreshExtensions(client)
    },
  })
}

export function useRemoveSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => extensionsV1.removeSource(id),
    onSuccess: () => refreshExtensions(client),
  })
}

/** Turns the community catalog on or off (HAK-763). Off also hides Discover's offer. */
export function useSetCommunity() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (enabled: boolean) => extensionsV1.setCommunity(enabled),
    onSuccess: () => client.invalidateQueries({ queryKey: extensionKeys.all }),
  })
}

/** The GitHub account the Owner connected for extension reads, if any (HAK-375). */
export const useGitHubAccount = () => useQuery({ queryKey: extensionKeys.github, queryFn: ({ signal }) => extensionsV1.github(signal) })

export function useDisconnectGitHub() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => extensionsV1.disconnectGitHub(),
    onSuccess: () => client.invalidateQueries({ queryKey: extensionKeys.github }),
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

/** "3 widgets", or false for none. */
export const counted = (count: number, one: string) => count > 0 && `${count} ${one}${count === 1 ? "" : "s"}`
export function contentsLabel({ runtime, widgets, complications = [] }: Pick<V1ExtensionManifest, "runtime" | "widgets" | "complications">) {
  const parts = [runtime && "1 integration", counted(widgets.length, "widget"), counted(complications.length, "complication")].filter(Boolean)
  return parts.join(" · ") || "Nothing"
}

function queue() {
  let last: Promise<unknown> = Promise.resolve()
  return function run<T>(read: () => Promise<T>) {
    const next = last.then(read, read)
    last = next.catch(() => undefined)
    return next
  }
}
/** Runs update checks and release lists one at a time: the server reads GitHub two requests at a time and refuses more (HAK-394). */
const oneAtATime = queue()
/** The server reads summaries one at a time too; waiting here keeps a long catalog from taking every connection. */
const summaryAtATime = queue()

/** A release that fails its checks is an answer; a busy server is worth asking again. */
const retrySummary = (count: number, error: unknown) => count < 3 && error instanceof RequestError && error.problem?.code === "TRY_LATER"

/**
 * Reads the catalog and the releases of extensions that aren't installed from GitHub again (HAK-601). What's on screen
 * stays until its replacement is read, and stays for good where GitHub doesn't answer.
 */
export function useRefreshDiscover() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (installed: InstalledExtension[]) => {
      // The catalog first: it says which version of a listed extension to read.
      const catalog = await extensionsV1.browse(undefined, true)
      client.setQueryData(extensionKeys.catalog, catalog)
      const own = new Set(installed.map(item => item.repository))
      await Promise.allSettled(catalog.items.filter(item => !own.has(item.repository)
        // Community releases that were never on screen are still unread.
        && (item.origin !== "community" || client.getQueryState(extensionKeys.summary(item.repository)))).map(({ repository }) => client.fetchQuery({
        queryKey: extensionKeys.summary(repository), staleTime: 0, retry: retrySummary,
        queryFn: ({ signal }) => summaryAtATime(() => extensionsV1.summary(repository, signal, true)),
      })))
    },
  })
}

/** What Discover and Sources show of extensions that aren't installed, by repository (HAK-594). */
export const useSummaries = (repositories: string[]) => useQueries({
  queries: repositories.map(repository => ({
    queryKey: extensionKeys.summary(repository), staleTime: 3_600_000,
    retry: retrySummary,
    queryFn: ({ signal }: { signal: AbortSignal }) => summaryAtATime(() => extensionsV1.summary(repository, signal)),
  })),
  combine: results => new Map(repositories.map((repository, index) => [repository, results[index]!])),
})

/**
 * The verified update an installed extension should take, or null when it's current: newer than the active release,
 * compatible, and the catalog's pick for one from a catalog. Kept for ten minutes; "Check for updates" refreshes it.
 */
const availableUpdate = (id: string) => queryOptions({
  queryKey: extensionKeys.update(id), retry: false, staleTime: 600_000,
  queryFn: ({ signal }) => oneAtATime(() => extensionsV1.availableUpdate(id, signal)),
})
export const useAvailableUpdate = (id: string) => useQuery(availableUpdate(id))

/** What an update takes off displays, checked each time its dialog opens. */
export const useUpdateImpact = (id: string, version: string | undefined, enabled: boolean) => useQuery({
  queryKey: extensionKeys.updateImpact(id, version), enabled: enabled && Boolean(version), retry: false, staleTime: 0, gcTime: 0,
  queryFn: ({ signal }) => extensionsV1.updateImpact(id, version!, signal),
})

export type UpdatePolicy = InstalledExtension["update"]["policy"]
export type UpdateState = InstalledExtension["update"]

/** The household's rule for extension updates (HAK-399). */
export const useUpdatePolicy = () => useQuery({ queryKey: extensionKeys.updatePolicy, queryFn: ({ signal }) => extensionsV1.updatePolicy(signal).then(result => result.policy) })

export function useSetUpdatePolicy() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (policy: UpdatePolicy) => extensionsV1.setUpdatePolicy(policy),
    onSuccess: ({ policy }) => {
      client.setQueryData(extensionKeys.updatePolicy, policy)
      return client.invalidateQueries({ queryKey: extensionKeys.installed })
    },
  })
}

/** Writes an extension's new update state into the installed list, then reads the list and its preview again. */
function storeUpdateState(client: QueryClient, id: string, update: UpdateState) {
  client.setQueryData<InstalledExtension[]>(extensionKeys.installed, items => items?.map(item => item.id === id ? { ...item, update } : item))
  return Promise.all([
    client.invalidateQueries({ queryKey: extensionKeys.installed }),
    client.invalidateQueries({ queryKey: extensionKeys.update(id) }),
    client.invalidateQueries({ queryKey: ["notifications"] }),
  ])
}

/** One extension's own rule; null follows the household's. */
export function useSetExtensionUpdatePolicy(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (policy: UpdatePolicy | null) => extensionsV1.setExtensionUpdatePolicy(id, policy),
    onSuccess: update => storeUpdateState(client, id, update),
  })
}

export function useSkipVersion(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ version, skip }: { version: string; skip: boolean }) =>
      skip ? extensionsV1.skipVersion(id, version) : extensionsV1.unskipVersion(id, version),
    onSuccess: update => storeUpdateState(client, id, update),
  })
}

/** "Check for updates": asks the server to look now, one extension at a time, and refreshes what it found. */
export function useCheckForUpdates() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const failed: string[] = []
      for (const id of ids) {
        try { await storeUpdateState(client, id, await oneAtATime(() => extensionsV1.checkForUpdate(id))) }
        catch { failed.push(id) }
      }
      return failed
    },
  })
}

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

/** One extension's part in Update all: ready with its checked release, left for the Owner to look at, or failed its check. */
export type UpdateAllCheck = { preview: ExtensionPreview } | { left: "permissions" | "widgets" | "gone" } | { error: unknown }

/** Checks each update as its own dialog would. One that asks for more access or takes something off a display is left for the Owner. */
export const useUpdateAllChecks = (extensions: InstalledExtension[]) => {
  const client = useQueryClient()
  return useQueries({
    queries: extensions.map(({ id }) => ({
      queryKey: ["extensions-update-all", id], retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<UpdateAllCheck> => {
        try {
          const preview = await client.fetchQuery(availableUpdate(id))
          if (!preview) return { left: "gone" }
          if (preview.runtimeWidening.length) return { left: "permissions" }
          const { displays } = await oneAtATime(() => extensionsV1.updateImpact(id, preview.version, signal))
          return displays.length ? { left: "widgets" } : { preview }
        } catch (error) { return { error } }
      },
    })),
    combine: results => results.map(result => result.data),
  })
}

/** Updates extensions one after another. One that fails doesn't stop the rest. */
export function useUpdateAll() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ updates, onResult }: {
      updates: { extension: InstalledExtension; preview: ExtensionPreview }[]; onResult: (id: string, result: "updating" | "updated" | { error: unknown }) => void
    }) => {
      let failed = 0
      for (const { extension: { id, activeVersion }, preview } of updates) {
        onResult(id, "updating")
        try {
          await extensionsV1.update(id, preview, activeVersion)
          onResult(id, "updated")
        } catch (error) {
          failed++
          onResult(id, { error })
        }
      }
      return failed
    },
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

/** Whether unpublished extensions can be installed from files (HAK-600). */
export const useDeveloperMode = () => useQuery({
  queryKey: extensionKeys.developerMode, queryFn: ({ signal }) => extensionsV1.developerMode(signal).then(result => result.enabled),
})

export function useSetDeveloperMode() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (enabled: boolean) => extensionsV1.setDeveloperMode(enabled),
    onSuccess: ({ enabled }) => {
      client.setQueryData(extensionKeys.developerMode, enabled)
      return client.invalidateQueries({ queryKey: extensionKeys.computers })
    },
  })
}

export type TestBuildCheck = V1ExtensionTestBuildCheck
export const useCheckTestBuild = () => useMutation({ mutationFn: (file: File) => extensionsV1.checkTestBuild(file) })

export function useInstallTestBuild() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ source, check }: { source: TestBuildSource; check: TestBuildCheck }) =>
      source instanceof File ? extensionsV1.installTestBuild(source, check) : extensionsV1.installComputerBuild(source.id, check),
    onSettled: () => Promise.all([refreshActivation(client), client.invalidateQueries({ queryKey: ["notifications"] })]),
  })
}

export type ExtensionComputer = V1ExtensionComputer
/** A test build comes from a file the Owner chose, or from a computer running haku dev (HAK-621). */
export type TestBuildSource = File | ExtensionComputer

export const useComputers = (enabled = true) => useQuery({
  queryKey: extensionKeys.computers, enabled, queryFn: ({ signal }) => extensionsV1.computers(signal).then(page => page.items),
})

/** The computer whose saves an installed extension follows right now, if any. */
export function useLiveComputer(extension: InstalledExtension | undefined) {
  const computers = useComputers(Boolean(extension?.testBuild))
  return extension?.testBuild ? computers.data?.find(computer => computer.live && computer.extension.id === extension.packageKey) : undefined
}

/** The computer showing this code. A code nobody shows is an answer, so it isn't asked again. */
export const useComputerByCode = (code: string, enabled: boolean) => useQuery({
  queryKey: extensionKeys.computerCode(code), enabled, retry: false, gcTime: 0, queryFn: ({ signal }) => extensionsV1.findComputer(code, signal),
})

export function useApproveComputer() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (code: string) => extensionsV1.approveComputer(code),
    onSuccess: () => client.invalidateQueries({ queryKey: extensionKeys.computers }),
  })
}

export function useRemoveComputer() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => extensionsV1.removeComputer(id),
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: extensionKeys.computers }), client.invalidateQueries({ queryKey: ["notifications"] })]),
  })
}

/** The build that waits on a computer, checked again whenever a newer one arrives. */
export const useComputerBuild = (id: string, enabled: boolean) => useQuery({
  queryKey: extensionKeys.computerBuild(id), enabled, retry: false, gcTime: 0, queryFn: ({ signal }) => extensionsV1.computerBuild(id, signal),
})

/** Widgets, their footprints and complications that differ between two releases, for the update preview. */
export function releaseChanges(current: { key: string; title: string; layouts?: { footprint: string }[] }[], next: typeof current) {
  type Sized = { layouts: { footprint: string }[] }
  /** A layout's list (HAK-814) counts as its sizes and ranges, so only those that differ are named. */
  const sized = ({ layouts = [] }: { layouts?: { footprint: string }[] }): Sized => ({ layouts: layouts.flatMap(({ footprint }) => widgetFootprintEntries(footprint).map(footprint => ({ footprint }))) })
  // A size inside another release's range isn't a change, so 4×4 becoming 4×4 to 6×8 only adds.
  const covers = ({ layouts }: Sized, footprint: string) => {
    const cells = footprint === "page" ? [footprint] : widgetFootprintSizes(footprint).map(({ cols, rows }) => widgetFootprint(cols, rows))
    return cells.every(cell => layouts.some(layout => widgetFootprintCovers(layout.footprint, cell)))
  }
  const missing = (from: Sized, other: Sized) => [...new Set(from.layouts.filter(({ footprint }) => !covers(other, footprint)).map(({ footprint }) => sizeLabel(footprint)))]
  const changes: string[] = []
  for (const widget of next) {
    const before = current.find(item => item.key === widget.key)
    if (!before) { changes.push(`Adds ${widget.title}`); continue }
    // A complication has no sizes.
    const sizes = sized(widget), sizesBefore = sized(before)
    const added = missing(sizes, sizesBefore)
    // A range can lose only some of its sizes, so what is left says it best.
    if (missing(sizesBefore, sizes).length) changes.push(`${widget.title} now comes in ${[...new Set(sizes.layouts.map(({ footprint }) => sizeLabel(footprint)))].join(", ")}`)
    else if (added.length) changes.push(`${widget.title} adds ${added.join(", ")}`)
  }
  for (const widget of current) if (!next.some(item => item.key === widget.key)) changes.push(`Removes ${widget.title}`)
  return changes
}

/** A footprint as people read it: 2×2, 2×1 to 4×1, or Full Page for a `page` layout. */
export function sizeLabel(footprint: string) {
  return footprint === "full" ? "Full Page" : widgetFootprintLabel(footprint)
}

/** A release's widgets that Studio draws and the titles of any on another widget format, which it only lists. */
export function releaseWidgets(packages: readonly ({ formatVersion?: unknown; kind?: unknown; title?: unknown } & object)[]) {
  const widgets = packages.filter((item): item is WidgetManifest => item.formatVersion === 1 && item.kind === "widget")
  const older = packages.filter(item => item.formatVersion !== 1).map(item => String(item.title))
  return { widgets, older }
}

/** The packages of an installed extension, read from this server's widget catalog by key. */
export function useInstalledPackages(packageKey: string | undefined) {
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

/** Those of them that are widgets. */
export function useInstalledWidgets(packageKey: string | undefined) {
  const packages = useInstalledPackages(packageKey)
  return packages && releaseWidgets(packages).widgets
}

/** Everything a release puts on displays, for comparing it with what is installed. */
export const releasePackages = ({ widgets, complications }: Pick<V1ExtensionSummary, "widgets" | "complications">) =>
  [...widgets, ...complications].map(item => item.package)
