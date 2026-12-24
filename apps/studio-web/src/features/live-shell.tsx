import type { ReactNode } from "react"
import { Link } from "react-router"
import { useAuthState, useFleet } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { usePageTitle } from "@/hooks/use-page-title"
import { useSession } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"
import { useReleases } from "./about/data"
import { useIntegrationCount } from "./integrations/data"
import { useAccounts } from "./people/data"
import { useInstalledExtensions } from "./extensions/data"
import { LiveNotificationTray } from "./notifications/notification-tray"

const sectionLabels = {
  displays: "Displays", integrations: "Integrations", spaces: "Spaces", people: "People", account: "Account settings",
  activity: "Activity", extensions: "Extensions", overview: "Overview", settings: "Settings", about: "About",
}

export const groups = navGroups.map(group => ({
  ...group,
  items: group.items.map(item => Object.hasOwn(sectionLabels, item.id) ? { ...item, available: true } : item),
}))

export function LiveShell({ title, detail, section = "displays", page, parent, tabTitle, navGroups: override, extraCounts, children }: {
  title: string
  detail?: boolean
  section?: keyof typeof sectionLabels
  /** A page inside a section with sub-items, such as "installed" under Extensions. */
  page?: string
  /** Where a detail page's breadcrumb leads, when not the section itself. */
  parent?: { label: string; to: string }
  /** Names the browser tab, when the page and its section don’t say enough. */
  tabTitle?: string
  /** MOCK */ navGroups?: typeof groups; extraCounts?: Record<string, number>
  children: ReactNode
}) {
  usePageTitle(...tabTitle ? [tabTitle] : [title, detail ? sectionLabels[section] : undefined])
  const session = useSession()
  const owner = session.account.role === "owner"
  const setupOpen = useAuthState().data?.setupOpen
  const fleet = useFleet()
  const integrations = useIntegrationCount(owner)
  const accounts = useAccounts(owner)
  const releases = useReleases()
  const extensions = useInstalledExtensions(owner)
  const waiting = extensions.data?.filter(item => item.update.candidate).length
  return (
    <AppShell title={title} groups={override ?? groups} active={page ? `${section}/${page}` : section} role={session.account.role}
      parentCrumb={detail ? parent ?? { label: sectionLabels[section], to: `/${section}` } : undefined}
      counts={{
        displays: !fleet.pending && !fleet.error ? fleet.displays.length : undefined,
        spaces: fleet.spaceCount,
        integrations: owner && integrations.isSuccess ? integrations.data : undefined,
        people: owner && accounts.isSuccess ? accounts.data.length : undefined,
        "extensions/installed": extensions.data?.length,
        "extensions/updates": waiting, ...extraCounts,
      }}
      about={{ update: releases.data?.status === "available" }}
      tray={<LiveNotificationTray />}
      account={session.account} accountSettings onSignOut={session.signOut}>
      {session.signOutError && <Alert variant="error" className="m-4 w-auto">{session.signOutError}</Alert>}
      {setupOpen && <div className="flex items-center gap-3 border-b border-haku-divider-subtle bg-haku-raised px-4 py-2 text-sm sm:px-6 lg:px-10">
        <span className="me-auto">Setup isn’t finished</span>
        <Button variant="outline" size="sm" render={<Link to="/setup" />}>Continue setup</Button>
      </div>}
      {children}
    </AppShell>
  )
}
