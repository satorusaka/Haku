import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { CalendarColor } from "@haku/contracts/widgets"
import { studioApi, type Integration, type IntegrationResource } from "@/api/client"
import { fallbackPollMs, keys } from "@/api/queries"

export const integrationKeys = {
  list: ["integrations"] as const,
  providers: ["integration-providers"] as const,
  detail: (id: string) => ["integrations", id] as const,
  resources: (id: string) => ["integrations", id, "resources"] as const,
  impact: (id: string) => ["integrations", id, "write-impact"] as const,
  connection: (id: string) => ["integrations", id, "connection"] as const,
  runtime: (id: string) => ["integrations", id, "runtime"] as const,
  signIn: (id: string) => ["integrations", id, "sign-in"] as const,
  replacement: (id: string, target: string | null) => ["integrations", id, "replacement", target] as const,
  access: (id: string) => ["integrations", id, "access"] as const,
}

const integrationListQuery = {
  queryKey: integrationKeys.list, queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrations(signal),
}

export const useIntegrations = () => useQuery({ ...integrationListQuery, refetchInterval: fallbackPollMs })
export const useIntegrationCount = (enabled: boolean) => useQuery({
  ...integrationListQuery, enabled, select: integrations => integrations.length,
})

/** Owner only. Everything that can be connected: built-in providers, then installed extensions (HAK-517). */
export const useProviders = () => useQuery({
  queryKey: integrationKeys.providers, queryFn: ({ signal }) => studioApi.integrationProviders(signal),
})

/** The provider a connection was made with. */
export function useProvider(integration: Pick<Integration, "kind" | "extensionId">) {
  return useProviders().data?.find(provider => provider.kind === integration.kind && provider.extensionId === (integration.extensionId ?? null))
}

/** What uses a connection and, with a target, what would stand in for each resource (HAK-518). */
export const useIntegrationReplacement = (id: string, target: string | null) => useQuery({
  queryKey: integrationKeys.replacement(id, target),
  queryFn: ({ signal }) => studioApi.integrationReplacement(id, target, signal),
  // What is in use stays on screen while a target's matches load.
  placeholderData: keepPreviousData,
})

/** Saves a connection's settings and reads again what they change. */
export function useSaveIntegrationSettings(id: string) {
  const client = useQueryClient()
  return useMutation({
    gcTime: 0,
    mutationFn: (settings: Record<string, string>) => studioApi.updateIntegrationSettings(id, settings),
    onSuccess: async result => {
      client.setQueryData(integrationKeys.detail(id), result)
      await client.invalidateQueries({ queryKey: integrationKeys.connection(id) })
      void client.invalidateQueries({ queryKey: integrationKeys.resources(id) })
      void refreshIntegrations(client)
    },
  })
}

/** Shows what the list it was opened from knows while the connection itself loads. */
export function useIntegration(id: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: integrationKeys.detail(id),
    queryFn: ({ signal }) => studioApi.integration(id, signal),
    refetchInterval: fallbackPollMs,
    placeholderData: listedIntegration(client, id),
  })
}

/** A connection as the last list that was read has it. */
export const listedIntegration = (client: QueryClient, id: string) =>
  client.getQueryData<Integration[]>(integrationKeys.list)?.find(item => item.id === id)

export function resourcesQuery(id: string) {
  return {
    queryKey: integrationKeys.resources(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrationResources(id, signal),
    refetchInterval: fallbackPollMs,
  }
}

/** What an extension connection's code is doing (HAK-207), read every 10 seconds while a page shows it. */
export const runtimeQuery = (id: string) => ({
  queryKey: integrationKeys.runtime(id),
  queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrationRuntime(id, signal),
  refetchInterval: 10_000,
})

export const useIntegrationResources = (id: string) => useQuery(resourcesQuery(id))

/** Owner only. Enables or disables one resource for every Space, then refreshes the catalog and the pickers. */
export function useSetResourceEnabled(integrationId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ resourceId, enabled }: { resourceId: string; enabled: boolean }) =>
      studioApi.setResourceEnabled(integrationId, resourceId, enabled),
    onSuccess: ({ id, enabled }) => {
      client.setQueryData<IntegrationResource[]>(integrationKeys.resources(integrationId), resources =>
        resources?.map(resource => resource.id === id ? { ...resource, enabled, disabledAt: enabled ? null : new Date().toISOString() } : resource))
      void client.invalidateQueries({ queryKey: integrationKeys.resources(integrationId) })
      void client.invalidateQueries({ predicate: availableResources })
    },
  })
}

/**
 * Owner only. Sets a calendar's colour for every widget that shows it (HAK-371), or with null leaves it automatic. The
 * catalog and the editor's resource lists take the new colour at once, so pickers and previews show it before a refetch.
 */
export function useSetResourceColor() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ integrationId, resourceId, color }: { integrationId: string; resourceId: string; color: CalendarColor | null }) =>
      studioApi.setResourceColor(integrationId, resourceId, color),
    onSuccess: ({ id, color, automaticColor, colorChosen }, { integrationId }) => {
      const recolor = <T extends { id: string }>(items: T[] | undefined) =>
        Array.isArray(items) ? items.map(item => item.id === id ? { ...item, color, automaticColor, colorChosen } : item) : items
      client.setQueryData<IntegrationResource[]>(integrationKeys.resources(integrationId), recolor)
      client.setQueriesData<{ id: string }[]>({ predicate: availableResources }, recolor)
      void client.invalidateQueries({ queryKey: integrationKeys.resources(integrationId) })
      void client.invalidateQueries({ predicate: availableResources })
    },
  })
}

/** The editor's list of resources available to a Space. */
const availableResources = ({ queryKey }: { queryKey: readonly unknown[] }) => queryKey[0] === "spaces" && queryKey[2] === "resources"

export function refreshIntegrations(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: integrationKeys.list, exact: true }),
    client.invalidateQueries({ queryKey: integrationKeys.providers }),
    client.invalidateQueries({ predicate: availableResources }),
    client.invalidateQueries({ queryKey: keys.widgetIntegrations }),
  ])
}

export function useReconnectIntegration(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => studioApi.reconnectIntegration(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: integrationKeys.detail(id) })
      void refreshIntegrations(client)
    },
  })
}

export const supportsControl = (resource: IntegrationResource) =>
  resource.availability !== "retired" && resource.capabilities.includes("light.power.v1")
