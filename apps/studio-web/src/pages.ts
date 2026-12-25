import type { ComponentType } from "react"
import { matchRoutes, type RouteObject } from "react-router"
import { lazyPage, type LazyPage } from "@/lib/lazy-page"
// In the first download, unlike the pages, so they can stand in while a page's code loads.
import { AboutSkeleton } from "@/features/skeletons/about"
import { DisplaySkeleton, DisplaysSkeleton } from "@/features/skeletons/displays"
import { DiscoverSkeleton, ExtensionSkeleton, InstalledSkeleton, SourcesSkeleton, UpdatesSkeleton } from "@/features/skeletons/extensions"
import { AddIntegrationSkeleton, ConnectedSkeleton, IntegrationSkeleton, ReplaceSkeleton } from "@/features/skeletons/integrations"
import { ActivitySkeleton, PeopleSkeleton, SpaceSkeleton, SpacesSkeleton } from "@/features/skeletons/lists"
import { OverviewSkeleton } from "@/features/skeletons/overview"
import { AccountSkeleton, CalendarsSkeleton, SettingsSkeleton } from "@/features/skeletons/settings"

export const sectionLabels = {
  displays: "Displays", integrations: "Integrations", spaces: "Spaces", people: "People", account: "Account settings",
  activity: "Activity", extensions: "Extensions", overview: "Overview", settings: "Settings", about: "About",
}
export type StudioSection = keyof typeof sectionLabels

/** Where a page sits in the shell: its sidebar item, breadcrumb and browser tab. A page can refine it with PageName. */
export type PagePlace = {
  title: string
  section: StudioSection
  /** A page inside a section with sub-items, such as "installed" under Extensions. */
  page?: string
  detail?: boolean
  /** Where a detail page's breadcrumb leads, when not the section itself. */
  parent?: { label: string; to: string }
}

export type StudioPage = PagePlace & {
  id: string
  paths: string[]
  /** Owner-only pages send Editors to Overview. */
  ownerOnly?: boolean
  component: LazyPage
  /** The page while its code loads, under the name of what it opens when a list already knows it. */
  skeleton: ComponentType<{ title?: string }>
}

const extensions = () => import("@/features/extensions/extensions")
const spaces = () => import("@/features/spaces/spaces")
const integrationsParent = { label: "Integrations", to: "/integrations" }
const connectedParent = { label: "Connected", to: "/integrations" }

/** Every page drawn inside Studio's shell. The editor, setup and sign-in take the whole window (app.tsx). */
export const studioPages: StudioPage[] = [
  { id: "overview", paths: ["/overview"], section: "overview", title: "Overview",
    skeleton: OverviewSkeleton, component: lazyPage(() => import("@/features/overview/overview").then(module => module.default)) },
  // Add display opens over the same page.
  { id: "displays", paths: ["/displays", "/displays/add"], section: "displays", title: "Displays",
    skeleton: DisplaysSkeleton, component: lazyPage(() => import("@/features/displays/display-fleet").then(module => module.DisplayFleet)) },
  { id: "display", paths: ["/displays/:displayId"], section: "displays", title: "Display", detail: true,
    skeleton: DisplaySkeleton, component: lazyPage(() => import("@/features/displays/live-overview").then(module => module.LiveDisplayOverview)) },
  { id: "spaces", paths: ["/spaces"], section: "spaces", title: "Spaces", skeleton: SpacesSkeleton, component: lazyPage(() => spaces().then(module => module.Spaces)) },
  { id: "space", paths: ["/spaces/:spaceId"], section: "spaces", title: "Space", detail: true,
    skeleton: SpaceSkeleton, component: lazyPage(() => spaces().then(module => module.SpaceDetail)) },
  { id: "integrations", paths: ["/integrations"], section: "integrations", page: "connected", title: "Connected", detail: true,
    parent: integrationsParent, ownerOnly: true, skeleton: ConnectedSkeleton, component: lazyPage(() => import("@/features/integrations/integration-list").then(module => module.default)) },
  { id: "add-integration", paths: ["/integrations/new"], section: "integrations", page: "new", title: "Add integration", detail: true,
    parent: integrationsParent, ownerOnly: true, skeleton: AddIntegrationSkeleton, component: lazyPage(() => import("@/features/integrations/add-integration").then(module => module.default)) },
  { id: "integration", paths: ["/integrations/:integrationId"], section: "integrations", page: "connected", title: "Integration", detail: true,
    parent: connectedParent, ownerOnly: true, skeleton: IntegrationSkeleton, component: lazyPage(() => import("@/features/integrations/integration-detail").then(module => module.default)) },
  { id: "replace-integration", paths: ["/integrations/:integrationId/replace"], section: "integrations", page: "connected", title: "Replace", detail: true,
    parent: connectedParent, ownerOnly: true, skeleton: ReplaceSkeleton, component: lazyPage(() => import("@/features/integrations/replace-integration").then(module => module.default)) },
  { id: "discover", paths: ["/extensions"], section: "extensions", page: "discover", title: "Discover", detail: true, ownerOnly: true,
    skeleton: DiscoverSkeleton, component: lazyPage(() => extensions().then(module => module.DiscoverExtensions)) },
  { id: "installed", paths: ["/extensions/installed"], section: "extensions", page: "installed", title: "Installed", detail: true, ownerOnly: true,
    skeleton: InstalledSkeleton, component: lazyPage(() => extensions().then(module => module.InstalledExtensions)) },
  { id: "updates", paths: ["/extensions/updates"], section: "extensions", page: "updates", title: "Updates", detail: true, ownerOnly: true,
    skeleton: UpdatesSkeleton, component: lazyPage(() => extensions().then(module => module.ExtensionUpdatesPage)) },
  { id: "sources", paths: ["/extensions/sources"], section: "extensions", page: "sources", title: "Sources", detail: true, ownerOnly: true,
    skeleton: SourcesSkeleton, component: lazyPage(() => extensions().then(module => module.ExtensionSources)) },
  { id: "extension", paths: ["/extensions/:owner/:repo"], section: "extensions", page: "discover", title: "Extension", detail: true,
    parent: { label: "Discover", to: "/extensions" }, ownerOnly: true, skeleton: ExtensionSkeleton, component: lazyPage(() => import("@/features/extensions/extension-detail").then(module => module.default)) },
  { id: "people", paths: ["/people"], section: "people", title: "People", ownerOnly: true,
    skeleton: PeopleSkeleton, component: lazyPage(() => import("@/features/people/people").then(module => module.default)) },
  { id: "activity", paths: ["/activity"], section: "activity", title: "Activity", ownerOnly: true,
    skeleton: ActivitySkeleton, component: lazyPage(() => import("@/features/operations/activity").then(module => module.default)) },
  { id: "settings", paths: ["/settings"], section: "settings", title: "Settings", ownerOnly: true,
    skeleton: SettingsSkeleton, component: lazyPage(() => import("@/features/settings/household-settings").then(module => module.default)) },
  { id: "calendars", paths: ["/settings/calendars"], section: "settings", title: "Calendars", detail: true, ownerOnly: true,
    skeleton: CalendarsSkeleton, component: lazyPage(() => import("@/features/settings/household-calendars").then(module => module.default)) },
  { id: "account", paths: ["/account"], section: "account", title: "Account settings",
    skeleton: AccountSkeleton, component: lazyPage(() => import("@/features/account/account-settings").then(module => module.default)) },
  { id: "about", paths: ["/about"], section: "about", title: "About",
    skeleton: AboutSkeleton, component: lazyPage(() => import("@/features/about/about").then(module => module.default)) },
]

export const LiveEditor = lazyPage(() => import("@/features/editor/live-editor").then(module => module.default))
const editorPath = "/displays/:displayId/editor"

const routes: (RouteObject & { target?: StudioPage })[] = [
  ...studioPages.flatMap(target => target.paths.map(path => ({ path, target }))),
  { path: editorPath },
]
const match = (pathname: string) => matchRoutes(routes, pathname)?.[0]?.route as (typeof routes)[number] | undefined

/** The page an address shows inside the shell. */
export const pageAt = (pathname: string) => match(pathname)?.target

/** Downloads the code behind an address before it's opened. A failure is left for the click to report. */
export function preloadPage(pathname: string, owner: boolean) {
  const route = match(pathname)
  if (!route || (route.target?.ownerOnly && !owner)) return
  void (route.target?.component ?? LiveEditor).preload().catch(() => {})
}
