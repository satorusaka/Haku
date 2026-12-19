import { useQuery } from "@tanstack/react-query"
import { studioApi } from "@/api/client"
import { fallbackPollMs } from "@/api/queries"

export const peopleKeys = {
  accounts: ["accounts"] as const,
  invitations: ["invitations"] as const,
  memberships: ["space-members"] as const,
  members: (spaceId: string) => ["space-members", spaceId] as const,
}

export const useAccounts = (enabled = true) => useQuery({
  queryKey: peopleKeys.accounts,
  queryFn: ({ signal }) => studioApi.accounts(signal),
  enabled,
})

export const usePendingInvitations = (enabled = true) => useQuery({
  enabled,
  queryKey: peopleKeys.invitations,
  queryFn: ({ signal }) => studioApi.pendingInvitations(signal),
  refetchInterval: fallbackPollMs,
})
