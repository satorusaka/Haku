import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { studioApi, type IntegrationResource } from "@/api/client"
import { useSpaces } from "@/api/queries"

export const integrationKeys = {
  list: ["integrations"] as const,
  detail: (id: string) => ["integrations", id] as const,
  resources: (id: string) => ["integrations", id, "resources"] as const,
  impact: (id: string) => ["integrations", id, "write-impact"] as const,
  spaceResources: (id: string) => ["integration-space-resources", id] as const,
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

export function useResourceShares() {
  const spaces = useSpaces()
  const active = spaces.data?.filter(space => !space.archived) ?? []
  const catalogs = useQueries({
    queries: active.map(space => ({
      queryKey: integrationKeys.spaceResources(space.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.spaceResources(space.id, signal),
    })),
  })
  const byResource = new Map<string, string[]>()
  const byIntegration = new Map<string, Set<string>>()
  catalogs.forEach((catalog, index) => {
    const name = active[index]!.name
    for (const resource of catalog.data ?? []) {
      byResource.set(resource.id, [...(byResource.get(resource.id) ?? []), name])
      const names = byIntegration.get(resource.integrationId) ?? new Set<string>()
      names.add(name)
      byIntegration.set(resource.integrationId, names)
    }
  })
  return {
    byResource, byIntegration,
    pending: spaces.isPending || catalogs.some(catalog => catalog.isPending),
    error: spaces.error ?? catalogs.find(catalog => catalog.error)?.error,
    refresh: async () => {
      await spaces.refetch()
      await Promise.all(catalogs.map(catalog => catalog.refetch()))
    },
  }
}

export function refreshIntegrations(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: integrationKeys.list, exact: true }),
    client.invalidateQueries({ queryKey: ["integration-space-resources"] }),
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
