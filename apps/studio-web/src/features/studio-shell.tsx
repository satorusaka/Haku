import { Notification02Icon as BellIcon } from "@hugeicons/core-free-icons"
import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { Link, Navigate, useHref, useLocation } from "react-router"
import type { Space } from "@/api/client"
import { keys, listedDisplay, useAuthState, useFleet } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { PageErrorBoundary } from "@/components/haku/page-error"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { usePageTitle } from "@/hooks/use-page-title"
import { pageAt, preloadPage, sectionLabels, studioPages, type PagePlace } from "@/pages"
import { useIsOwner, useSession } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"
import { usePageScroll } from "@/shell/use-page-scroll"
import { useReleases } from "./about/data"
import { listedIntegration, useIntegrationCount } from "./integrations/data"
import { useAccounts } from "./people/data"
import { listedExtensionTitle, useInstalledExtensions } from "./extensions/data"
import { LiveNotificationTray } from "./notifications/notification-tray"

const groups = navGroups.map(group => ({
  ...group,
  items: group.items.map(item => Object.hasOwn(sectionLabels, item.id) ? { ...item, available: true } : item),
}))

type PageNaming = Partial<PagePlace> & {
  /** Names the browser tab, when the page and its section don’t say enough. */
  tabTitle?: string
}
const PageNaming = createContext<((naming: PageNaming | null) => void) | null>(null)

/** Tells the shell what a page is about once it knows: its title, and where it sits if that differs from the route. */
export function PageName({ title, page, parentLabel, parentTo }: { title: string | undefined; page?: string; parentLabel?: string; parentTo?: string }) {
  const setNaming = useContext(PageNaming)
  useLayoutEffect(() => {
    if (title === undefined) return
    setNaming?.({ title, ...page && { page }, ...parentLabel && parentTo && { parent: { label: parentLabel, to: parentTo } } })
    return () => setNaming?.(null)
  }, [setNaming, title, page, parentLabel, parentTo])
  return null
}

/**
 * The route around every page in the shell. The top bar and sidebar stay as they are while the page inside changes:
 * each page has its own Suspense boundary, so a click shows at once even when the page's code is still on its way.
 */
export function StudioShell() {
  const { pathname } = useLocation()
  const owner = useIsOwner()
  const client = useQueryClient()
  const page = pageAt(pathname)
  const [naming, setNaming] = useState<PageNaming | null>(null)
  usePageScroll()
  usePagePreload(owner)
  if (!page) return null
  if (page.ownerOnly && !owner) return <Navigate to="/overview" replace />
  const Page = page.component
  const known = page.detail ? knownTitle(client, page.id, pathname) : undefined
  return <StudioFrame {...page} {...known && { title: known }} {...naming}>
    <PageErrorBoundary resetKey={pathname}>
      <Suspense key={page.id} fallback={<page.skeleton title={known} />}><PageNaming value={setNaming}><Page /></PageNaming></Suspense>
    </PageErrorBoundary>
    <PageFocus pathname={pathname} title={naming?.title ?? known ?? page.title} />
  </StudioFrame>
}

/** What the page's display, Space, integration or extension is called, when a list that was already read has it. */
function knownTitle(client: QueryClient, page: string, pathname: string) {
  const [, , id = "", name = ""] = pathname.split("/")
  if (page === "display") return listedDisplay(client, id)?.name
  if (page === "space") return client.getQueryData<Space[]>(keys.spaces)?.find(space => space.id === id)?.name
  if (page === "integration") return listedIntegration(client, id)?.name
  if (page === "extension") return listedExtensionTitle(client, `${id}/${name}`.toLowerCase())
}

/** Downloads a page's code when its link is pointed at or focused, and the rest once Studio has nothing better to do. */
function usePagePreload(owner: boolean) {
  const base = useHref("/").replace(/\/$/, "")
  useEffect(() => {
    const ahead = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null
      if (link instanceof HTMLAnchorElement && link.origin === location.origin && link.pathname.startsWith(base + "/")) {
        preloadPage(link.pathname.slice(base.length), owner)
      }
    }
    document.addEventListener("pointerover", ahead, { passive: true })
    document.addEventListener("focusin", ahead)
    // One at a time, so they never hold up what the open page asks for.
    let stopped = false
    const rest = studioPages.filter(page => owner || !page.ownerOnly)
    const timer = setTimeout(async () => {
      for (const page of rest) {
        if (stopped) return
        await page.component.preload().catch(() => {})
      }
    }, 1_500)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("pointerover", ahead)
      document.removeEventListener("focusin", ahead)
    }
  }, [base, owner])
}

/**
 * After a move, says the new page's name to a screen reader. Focus stays on the sidebar item that was used; when what
 * had it went with the old page, it goes to the page area, unless the new page has taken it.
 */
function PageFocus({ pathname, title }: { pathname: string; title: string }) {
  const [first] = useState(pathname)
  const [moved, setMoved] = useState(false)
  useEffect(() => {
    if (pathname === first && !moved) return
    setMoved(true)
    if (document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true })
  }, [pathname, first, moved])
  return <p aria-live="polite" className="sr-only">{moved ? title : ""}</p>
}

/**
 * The same frame before the server has said who's signed in, around the page's placeholders. It asks for nothing, but
 * the page's code starts downloading.
 */
export function StudioOpening() {
  const { pathname } = useLocation()
  const { account } = useSession()
  const owner = account.role === "owner"
  const page = pageAt(pathname)
  usePageTitle(...page ? tabTitle(page) : [])
  useEffect(() => preloadPage(pathname, owner), [pathname, owner])
  if (!page || (page.ownerOnly && !owner)) return null
  return <AppShell {...framePlace(page)} groups={groups} role={account.role} about={{ update: false }} account={account} accountSettings
    tray={<Button variant="ghost" size="icon" className="text-haku-secondary" aria-label="Notifications"><StudioIcon icon={BellIcon} strokeWidth={1.5} /></Button>}>
    <page.skeleton />
  </AppShell>
}

const tabTitle = ({ title, detail, section }: PagePlace) => [title, detail ? sectionLabels[section] : undefined]
/** What the shell marks as open, and the way back from a detail page. */
const framePlace = ({ title, detail, section, page, parent }: PagePlace) => ({
  title, active: page ? `${section}/${page}` : section,
  parentCrumb: detail ? parent ?? { label: sectionLabels[section], to: `/${section}` } : undefined,
})

/** Studio's top bar and sidebar with live counts, around a page or the editor on a narrow screen. */
export function StudioFrame({ tabTitle: ownTabTitle, children, ...place }: PagePlace & PageNaming & { children: ReactNode }) {
  usePageTitle(...ownTabTitle ? [ownTabTitle] : tabTitle(place))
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
    <AppShell {...framePlace(place)} groups={groups} role={session.account.role}
      counts={{
        displays: !fleet.pending && !fleet.error ? fleet.displays.length : undefined,
        spaces: fleet.spaceCount,
        "integrations/connected": owner && integrations.isSuccess ? integrations.data : undefined,
        people: owner && accounts.isSuccess ? accounts.data.length : undefined,
        "extensions/installed": extensions.data?.length,
        "extensions/updates": waiting,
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
