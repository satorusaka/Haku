import { useMemo } from "react"
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { studioApi } from "@/api/client"
import { catalogOf, complicationsOf } from "./catalog"

type Version = Awaited<ReturnType<typeof studioApi.widgetVersion>>

/** Kept outside the hook and free of new objects per query, so the result stays the same until a package changes. */
const readVersions = (results: UseQueryResult<Version>[]) => ({
  packages: results.every(result => result.isSuccess) ? results.map(result => result.data.package) : undefined,
  error: results.find(result => result.error)?.error ?? null,
  failed: results.filter(result => result.isError).map(result => result.refetch),
})

/** Every installed widget's active package, so Studio can preview, configure and size any of them. */
export function useWidgetCatalog(enabled = true) {
  const definitions = useQuery({ queryKey: ["editor", "widgets"], queryFn: ({ signal }) => studioApi.widgets(signal), enabled })
  const versions = useQueries({
    queries: (definitions.data ?? []).map(widget => ({
      queryKey: ["editor", "widgets", widget.id, widget.activeVersionId],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.widgetVersion(widget.id, widget.activeVersionId, signal),
    })),
    combine: readVersions,
  })
  const { packages } = versions
  const entries = useMemo(() => packages && definitions.data ? definitions.data.flatMap((widget, index) => {
    const manifest = packages[index]
    return manifest ? [{ id: widget.id, key: widget.key, title: widget.title, manifest, extension: widget.extension }] : []
  }) : undefined, [definitions.data, packages])
  const catalog = useMemo(() => entries && catalogOf(entries), [entries])
  const complications = useMemo(() => entries ? complicationsOf(entries) : new Map(), [entries])
  return {
    catalog,
    /** Installed complications, for Full Page slots (doc 29). */
    complications,
    error: definitions.error ?? versions.error,
    /** Reads what failed again. */
    retry() {
      if (definitions.isError) void definitions.refetch()
      for (const refetch of versions.failed) void refetch()
    },
  }
}
