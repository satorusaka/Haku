import { createContext, useContext, useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { registryOf } from "@haku/browser/widget-runtime"
import { standardRegistry, type WidgetRegistry } from "@haku/contracts/widgets"
import { studioApi } from "@/api/client"

/**
 * The capability registry displays draw with: the standard capabilities and those installed extensions define
 * (HAK-362). Studio draws every widget against it, so an extension's widget previews as it will show, not as an
 * incompatible binding. The standard registry until it loads, or where Studio can't read it (a fixture page).
 */
export function useWidgetRegistry(): WidgetRegistry {
  const fixed = useContext(WidgetRegistryContext)
  const query = useQuery({ queryKey: ["editor", "capabilities"], queryFn: ({ signal }) => studioApi.capabilities(signal), enabled: !fixed, retry: false })
  return useMemo(() => fixed ?? (query.data ? registryOf({ capabilities: query.data.items }) : standardRegistry), [fixed, query.data])
}

/** A registry a page already has, such as an uninstalled release's own capabilities on its detail page. */
export const WidgetRegistryContext = createContext<WidgetRegistry | undefined>(undefined)
