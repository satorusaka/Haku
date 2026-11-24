import { useEffect, useState, type ReactNode } from "react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"

import type { Crumb } from "@/components/haku/breadcrumb"
import { HakuLogo } from "@/components/haku/logo"
import type { ServerStatus } from "@/components/haku/server-status"
import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useIsTablet, useMediaQuery } from "@/hooks/use-media-query"
import { useSession } from "@/session/session"
import { visibleNav } from "@/shell/nav"
import { NavList, Sidebar } from "@/shell/sidebar"
import { TopBar } from "@/shell/top-bar"

const SIDEBAR_KEY = "haku.studio.sidebar"

function readSidebarPreference(): "collapsed" | "expanded" | null {
  try {
    const value = localStorage.getItem(SIDEBAR_KEY)
    return value === "collapsed" || value === "expanded" ? value : null
  } catch {
    return null
  }
}

type AppShellProps = {
  crumbs: Crumb[]
  children: ReactNode
  /** Editor screens use the top bar without a sidebar. */
  layout?: "sidebar" | "editor"
  counts?: Partial<Record<string, number>>
  serverStatus: ServerStatus
  /** The installation name isn't in the API yet, so this is "Haku" (approved). */
  workspaceName?: string
  /** Fixtures for visual review show the full Sketch chrome: every destination and notifications (D3). */
  preview?: boolean
  topBarActions?: ReactNode
  /** Marks a nav item as current in fixtures. */
  activeNav?: string
}

/** Studio shell: top bar, grouped sidebar (Owner and Editor variants) and the phone navigation drawer. */
export function AppShell({
  crumbs,
  children,
  layout = "sidebar",
  counts,
  serverStatus,
  workspaceName = "Haku",
  preview = false,
  topBarActions,
  activeNav,
}: AppShellProps) {
  const { account } = useSession()
  const isTablet = useIsTablet()
  const isDesktop = useMediaQuery("(min-width: 1024px)")
  const [preference, setPreference] = useState(readSidebarPreference)
  const [navOpen, setNavOpen] = useState(false)
  const groups = visibleNav(account.role, { includeUnavailable: preview })
  const collapsed = preference ? preference === "collapsed" : !isDesktop

  const toggleSidebar = () => {
    const next = collapsed ? "expanded" : "collapsed"
    setPreference(next)
    try {
      localStorage.setItem(SIDEBAR_KEY, next)
    } catch {
      // The choice still applies for this visit.
    }
  }

  // ⌘B / Ctrl+B toggles the sidebar.
  useEffect(() => {
    if (layout !== "sidebar" || !isTablet) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  // Leaving phone width closes the drawer.
  useEffect(() => {
    if (isTablet) setNavOpen(false)
  }, [isTablet])

  const skipLink = (
    <a
      href="#main"
      className="sr-only rounded-md bg-surface-overlay px-3 py-2 text-text-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus-ring"
    >
      Skip to content
    </a>
  )

  if (!isTablet) {
    return (
      <div className="min-h-dvh bg-surface-canvas">
        {skipLink}
        <TopBar
          variant="compact"
          crumbs={crumbs}
          workspaceName={workspaceName}
          serverStatus={serverStatus}
          showNotifications={preview}
          navOpen={navOpen}
          onOpenNav={() => setNavOpen(true)}
        />
        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" showCloseButton={false} className="w-[min(300px,85vw)] gap-0 bg-surface-sidebar p-0">
            <div className="flex h-14 items-center justify-between border-b border-border-default px-4">
              <SheetTitle render={<div />}>
                <HakuLogo />
              </SheetTitle>
              <SheetClose render={<Button variant="ghost" size="icon-m" aria-label="Close navigation" />}>
                <Icon icon={Cancel01Icon} size={20} />
              </SheetClose>
            </div>
            <nav aria-label="Main" className="overflow-y-auto px-2 py-6">
              <NavList groups={groups} activeId={activeNav} counts={counts} onNavigate={() => setNavOpen(false)} />
            </nav>
          </SheetContent>
        </Sheet>
        <main id="main" tabIndex={-1} className="px-4 pt-4 pb-10 outline-none">
          {children}
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-surface-canvas">
      {skipLink}
      <TopBar
        variant={layout}
        crumbs={crumbs}
        workspaceName={workspaceName}
        serverStatus={serverStatus}
        showNotifications={preview}
        sidebarCollapsed={layout === "sidebar" && collapsed}
      >
        {topBarActions}
      </TopBar>
      <div className="flex">
        {layout === "sidebar" ? <Sidebar groups={groups} activeId={activeNav} counts={counts} collapsed={collapsed} onToggle={toggleSidebar} /> : null}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-6 pt-10 pb-16 outline-none lg:px-10">
          {children}
        </main>
      </div>
    </div>
  )
}
