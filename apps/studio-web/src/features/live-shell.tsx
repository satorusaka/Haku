import type { ReactNode } from "react"
import { useServerReady } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { useSession, initials } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"

const groups = navGroups.map(group => ({
  ...group,
  items: group.items.map(item => item.id === "displays" ? { ...item, available: true } : item),
}))

export function LiveShell({ title, displayCount, detail, children }: {
  title: string
  displayCount?: number
  detail?: boolean
  children: ReactNode
}) {
  const session = useSession()
  const ready = useServerReady()
  return (
    <AppShell title={title} groups={groups} active="displays" role={session.account.role}
      parentCrumb={detail ? { label: "Displays", to: "/displays" } : undefined}
      counts={displayCount ? { displays: displayCount } : undefined}
      status={ready.isPending ? "checking" : ready.data ? "online" : "offline"}
      account={initials(session.account.username)} onSignOut={session.signOut}>
      {session.signOutError && <Alert variant="error" className="m-4 w-auto">{session.signOutError}</Alert>}
      {children}
    </AppShell>
  )
}
