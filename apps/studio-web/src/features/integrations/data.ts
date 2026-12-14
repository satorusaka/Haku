import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { studioApi, type IntegrationResource } from "@/api/client"

export const integrationKeys = {
  list: ["integrations"] as const,
  detail: (id: string) => ["integrations", id] as const,
  resources: (id: string) => ["integrations", id, "resources"] as const,
  impact: (id: string) => ["integrations", id, "write-impact"] as const,
  connection: (id: string) => ["integrations", id, "connection"] as const,
  runtime: (id: string) => ["integrations", id, "runtime"] as const,
}

const integrationListQuery = {
  queryKey: integrationKeys.list, queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrations(signal),
}

export const useIntegrations = () => useQuery({ ...integrationListQuery, refetchInterval: 15_000 })
export const useIntegrationCount = (enabled: boolean) => useQuery({
  ...integrationListQuery, enabled, select: integrations => integrations.length,
})

export const useIntegration = (id: string) =>
  useQuery({
    queryKey: integrationKeys.detail(id),
    queryFn: ({ signal }) => studioApi.integration(id, signal),
    refetchInterval: query => query.state.data?.status === "connecting" ? 1_500 : 15_000,
  })

export function resourcesQuery(id: string) {
  return {
    queryKey: integrationKeys.resources(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrationResources(id, signal),
    refetchInterval: 15_000,
  }
}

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

/** The editor's list of resources available to a Space. */
const availableResources = ({ queryKey }: { queryKey: readonly unknown[] }) => queryKey[0] === "spaces" && queryKey[2] === "resources"

export function refreshIntegrations(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: integrationKeys.list, exact: true }),
    client.invalidateQueries({ predicate: availableResources }),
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
