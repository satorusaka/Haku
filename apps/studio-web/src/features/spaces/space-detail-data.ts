import { useQuery } from "@tanstack/react-query"
import { studioApi } from "@/api/client"
import { keys } from "@/api/queries"
import { peopleKeys, useAccounts } from "@/features/people/data"

export const useSpaceDisplays = (id: string) => useQuery({
  queryKey: keys.displays(id),
  queryFn: ({ signal }) => studioApi.displays(id, signal),
  select: displays => displays.filter(display => !display.archived),
})

export function useSpaceMembers(id: string, owner: boolean) {
  const accounts = useAccounts(owner)
  const memberships = useQuery({
    queryKey: peopleKeys.members(id),
    queryFn: ({ signal }) => studioApi.spaceMembers(id, signal),
    enabled: owner,
  })
  const byId = new Map(memberships.data?.map(member => [member.userId, member]))
  const enabled = (accounts.data ?? []).filter(account => account.active)
  return {
    accounts,
    memberships,
    active: enabled.filter(account => account.role === "owner" || byId.has(account.id)).map(account => ({
      ...account, name: account.username, joinedAt: byId.get(account.id)?.joinedAt,
    })),
    available: enabled.filter(account => account.role === "editor" && !byId.has(account.id))
      .sort((a, b) => a.username.localeCompare(b.username)),
  }
}
