import { useMemo } from "react"
import { useQueries, useQuery } from "@tanstack/react-query"
import { studioApi } from "@/api/client"
import { catalogOf } from "./catalog"

/** Every installed widget's active package, so Studio can preview, configure and size any of them. */
export function useWidgetCatalog(enabled = true) {
  const definitions = useQuery({ queryKey: ["editor", "widgets"], queryFn: ({ signal }) => studioApi.widgets(signal), enabled })
  const versions = useQueries({
    queries: (definitions.data ?? []).map(widget => ({
      queryKey: ["editor", "widgets", widget.id, widget.activeVersionId],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.widgetVersionV3(widget.id, widget.activeVersionId, signal),
    })),
  })
  const versionsReady = versions.every(query => query.isSuccess)
  const catalog = useMemo(() => versionsReady && definitions.data ? catalogOf(definitions.data.flatMap((widget, index) => {
    const version = versions[index]?.data
    return version ? [{ id: widget.id, key: widget.key, title: widget.title, manifest: version.package, extension: widget.extension }] : []
  })) : undefined, [definitions.data, versionsReady, versions])
  return {
    catalog,
    error: definitions.error ?? versions.find(query => query.error)?.error ?? null,
    /** Reads what failed again. */
    retry() {
      if (definitions.isError) void definitions.refetch()
      for (const query of versions) if (query.isError) void query.refetch()
    },
  }
}
