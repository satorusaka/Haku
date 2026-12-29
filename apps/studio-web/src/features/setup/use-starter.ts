import { useMemo, useState } from "react"
import { newId } from "@haku/browser"
import type { V1Configuration } from "@haku/contracts"
import { starterConfiguration, type Sources, type Starter } from "./starters"

/**
 * The page a starter makes from what the household has now, or the draft as it is. A page is built again whenever a
 * value changes, so its widgets keep their ids: with new ones, every tile would leave and fade in again.
 */
export function useStarter(current: V1Configuration | undefined, starter: Starter | "mine", sources: Sources | undefined) {
  const [ids] = useState(() => new Map<string, string>())
  return useMemo(() => !current || !sources ? undefined : starter === "mine" ? current
    : withSteadyIds(starterConfiguration(current, starter, sources), starter, ids), [current, sources, starter, ids])
}

/** Names each widget by its starter, kind and turn among that kind. */
function withSteadyIds(configuration: V1Configuration, starter: Starter, ids: Map<string, string>): V1Configuration {
  return {
    ...configuration,
    pages: configuration.pages.map(page => {
      const seen = new Map<string, number>()
      const steady = new Map(page.widgets.map(widget => {
        const turn = seen.get(widget.definitionId) ?? 0
        seen.set(widget.definitionId, turn + 1)
        const key = `${starter} ${widget.definitionId} ${turn}`
        if (!ids.has(key)) ids.set(key, newId())
        return [widget.id, ids.get(key)!]
      }))
      return {
        ...page,
        widgets: page.widgets.map(widget => ({ ...widget, id: steady.get(widget.id)! })),
        layouts: Object.fromEntries(Object.entries(page.layouts).map(([orientation, layout]) => [orientation, layout.type !== "grid" ? layout
          : { ...layout, placements: layout.placements.map(item => ({ ...item, instanceId: steady.get(item.instanceId)! })) }])),
      }
    }),
  }
}
