import { useQuery } from "@tanstack/react-query"
import { studioApi } from "@/api/client"

export const peopleKeys = {
  accounts: ["accounts"] as const,
  memberships: ["space-members"] as const,
  members: (spaceId: string) => ["space-members", spaceId] as const,
}

export const useAccounts = (enabled = true) => useQuery({
  queryKey: peopleKeys.accounts,
  queryFn: ({ signal }) => studioApi.accounts(signal),
  enabled,
})
