import type { ReactNode } from "react"
import { Stethoscope } from "lucide-react"
import { useServerReady } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { useSession, initials } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { navGroups, type NavItem } from "@/shell/nav"

const sectionLabels = {
  displays: "Displays", integrations: "Integrations", spaces: "Spaces", people: "People", account: "Account settings",
  activity: "Activity", diagnostics: "Diagnostics",
}
const diagnostics: NavItem = { id: "diagnostics", label: "Diagnostics", to: "/diagnostics", icon: Stethoscope, ownerOnly: true, available: true }

const groups = navGroups.map(group => ({
  ...group,
  items: [
    ...group.items.map(item => Object.hasOwn(sectionLabels, item.id) ? { ...item, available: true } : item),
    ...(group.id === "administration" ? [diagnostics] : []),
  ],
}))

export function LiveShell({ title, displayCount, detail, section = "displays", children }: {
  title: string
  displayCount?: number
  detail?: boolean
  section?: keyof typeof sectionLabels
  children: ReactNode
}) {
  const session = useSession()
  const ready = useServerReady()
  return (
    <AppShell title={title} groups={groups} active={section} role={session.account.role}
      parentCrumb={detail ? { label: sectionLabels[section], to: `/${section}` } : undefined}
      counts={displayCount ? { displays: displayCount } : undefined}
      status={ready.isPending ? "checking" : ready.data ? "online" : "offline"}
      account={initials(session.account.username)} accountSettings onSignOut={session.signOut}>
      {session.signOutError && <Alert variant="error" className="m-4 w-auto">{session.signOutError}</Alert>}
      {children}
    </AppShell>
  )
}
