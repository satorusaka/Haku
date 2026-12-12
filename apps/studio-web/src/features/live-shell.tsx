import type { ReactNode } from "react"
import { StethoscopeIcon as DiagnosticsIcon } from "@hugeicons/core-free-icons"
import { useFleet, useServerReady } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { useSession, initials } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { navGroups, type NavItem } from "@/shell/nav"
import { useIntegrationCount } from "./integrations/data"
import { useAccounts } from "./people/data"

const sectionLabels = {
  displays: "Displays", integrations: "Integrations", spaces: "Spaces", people: "People", account: "Account settings",
  activity: "Activity", diagnostics: "Diagnostics", extensions: "Extensions", overview: "Overview", settings: "Settings",
}
const diagnostics: NavItem = { id: "diagnostics", label: "Diagnostics", to: "/diagnostics", icon: DiagnosticsIcon, ownerOnly: true, available: true }

const groups = navGroups.map(group => ({
  ...group,
  items: [
    ...group.items.map(item => Object.hasOwn(sectionLabels, item.id) ? { ...item, available: true } : item),
    ...(group.id === "administration" ? [diagnostics] : []),
  ],
}))

export function LiveShell({ title, detail, section = "displays", children }: {
  title: string
  detail?: boolean
  section?: keyof typeof sectionLabels
  children: ReactNode
}) {
  const session = useSession()
  const ready = useServerReady()
  const owner = session.account.role === "owner"
  const fleet = useFleet()
  const integrations = useIntegrationCount(owner)
  const accounts = useAccounts(owner)
  return (
    <AppShell title={title} groups={groups} active={section} role={session.account.role}
      parentCrumb={detail ? { label: sectionLabels[section], to: `/${section}` } : undefined}
      counts={{
        displays: !fleet.pending && !fleet.error ? fleet.displays.length : undefined,
        spaces: fleet.spaceCount,
        integrations: owner && integrations.isSuccess ? integrations.data : undefined,
        people: owner && accounts.isSuccess ? accounts.data.length : undefined,
      }}
      status={ready.isPending ? "checking" : ready.data ? "online" : "offline"}
      account={initials(session.account.username)} accountSettings onSignOut={session.signOut}>
      {session.signOutError && <Alert variant="error" className="m-4 w-auto">{session.signOutError}</Alert>}
      {children}
    </AppShell>
  )
}
