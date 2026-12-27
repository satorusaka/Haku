import type { CSSProperties, ReactNode } from "react"
import { defaultDisplaySettings, gridRect, pageProfile, withGutter, type V1Configuration } from "@haku/contracts"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { Skeleton } from "@/components/ui/skeleton"
import { orderedPages } from "@/features/displays/page-order"
import { StudioFrame } from "@/features/studio-shell"
import { LiveNotificationTray } from "@/features/notifications/notification-tray"
import { cn } from "@/lib/utils"
import { useSession } from "@/session/session"
import { StudioPreferences } from "@/shell/app-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { EditorHeader, editorTabTitle, useEditorParent, useElementHeight, useElementSize } from "./editor-chrome"
import { InspectorSections } from "./inspector-sections"
import { openingViewport, PAGE_BEZEL_SIZE, pageLabelSpace, pageOrigins } from "./model"
import "./editor.css"
import { WorkspaceDots } from "./workspace-dots"

/** The page a display starts on and its screen, once the draft has loaded. */
function screenOf(configuration: V1Configuration | undefined, appearance: "light" | "dark", gutter: number) {
  const orientation = configuration?.defaultOrientation
  const profile = orientation && configuration.profiles[orientation]
  return profile ? { configuration, orientation, profile, appearance, gutter, pages: orderedPages(configuration) } : undefined
}
type LoadedScreen = NonNullable<ReturnType<typeof screenOf>>

/**
 * The editor while it loads: its real top bar and canvas, with placeholders where the controls, pages and inspector
 * will be. The draft usually arrives before the widgets it uses, so the pages show in their real places, with each
 * widget as a plain tile. An error takes the placeholders' place.
 */
export function EditorLoading({ displayId, name, configuration, appearance = "dark", gutter = defaultDisplaySettings.gutter, error, frameOnly = false }: {
  displayId: string
  name?: string
  configuration?: V1Configuration
  /** The display's own theme, once its settings have loaded. */
  appearance?: "light" | "dark"
  /** Its Gutters setting, likewise. */
  gutter?: number
  error?: ReactNode
  /** Leaves the placeholders out while the editor's code downloads: they fade in once, when it asks for the display. */
  frameOnly?: boolean
}) {
  const session = useSession()
  const { pagesLink, pagesLabel } = useEditorParent(displayId)
  const wide = useMediaQuery("(min-width: 1024px)")
  // The phone preview draws every display dark.
  const screen = screenOf(configuration, wide ? appearance : "dark", gutter)
  const status = !error && <p role="status" className="sr-only">Loading editor…</p>

  if (!wide) return <StudioFrame section="displays" title={name ?? "Display"} tabTitle={editorTabTitle(name)} detail>
    <div data-frame-only={frameOnly || undefined} className="mx-auto grid w-full max-w-xl content-start gap-4 px-4 pt-4 pb-10">
      {status}
      {error ?? <PhonePlaceholders displayId={displayId} name={name} screen={screen} />}
    </div>
  </StudioFrame>

  return <main aria-busy={!error} data-frame-only={frameOnly || undefined} className="editor-workspace studio-shell-type flex min-h-dvh flex-col bg-haku-canvas text-haku-primary">
    <EditorHeader name={name ?? (error ? "Display" : undefined)} pagesLink={pagesLink} pagesLabel={pagesLabel}>
      <LiveNotificationTray />
      <StudioPreferences account={session.account} accountSettings onSignOut={session.signOut} />
    </EditorHeader>
    {status}
    <div className="flex h-[max(36rem,calc(100dvh-3.5rem))] min-h-0">
      {error ? <section aria-label="Editor workspace" className="grid min-w-0 flex-1 place-items-center p-8">
        <div className="grid w-full max-w-md gap-3">{error}</div>
      </section> : <>
        <CanvasPlaceholders screen={screen} />
        <InspectorPlaceholders name={name} screen={screen} />
      </>}
    </div>
  </main>
}

function CanvasPlaceholders({ screen }: { screen?: LoadedScreen }) {
  const [chromeRef, chrome] = useElementHeight<HTMLDivElement>()
  const [canvasRef, canvas] = useElementSize<HTMLDivElement>()
  const view = screen && chrome > 0 && canvas.width > 0 ? openingViewport(screen.configuration, screen.profile, canvas, chrome) : undefined
  return <div ref={canvasRef} aria-hidden className="editor-canvas-column relative min-w-0 flex-1 overflow-hidden">
    <WorkspaceDots viewport={view} />
    <div className="editor-loading-late">
      {/* The same rows as the editor's floating controls, so pages start at the same height. */}
      <div ref={chromeRef} className="absolute inset-x-0 top-0 grid gap-y-0.5 pb-2">
        <div className="flex min-h-8 items-center justify-between gap-2 ps-8 pe-5 pt-6">
          <Skeleton className={cn("h-8 rounded-lg", screen?.configuration.profiles.landscape && screen.configuration.profiles.portrait ? "w-49" : "w-24")} />
          <div className="flex items-center gap-2"><Skeleton className="h-8 w-36 rounded-lg" /><Skeleton className="h-8 w-36 rounded-lg" /></div>
        </div>
        <div className="min-h-5" />
      </div>
      {screen && view && <PagePlaceholders screen={screen} view={view} />}
      <Skeleton className="absolute bottom-[22px] left-1/2 h-12 w-125 max-w-[calc(100%-4rem)] -translate-x-1/2 rounded-xl" />
    </div>
  </div>
}

function PagePlaceholders({ screen, view }: { screen: LoadedScreen; view: { x: number; y: number; zoom: number } }) {
  const { configuration, profile, pages } = screen
  const origins = pageOrigins(configuration, profile)
  return pages.map((page, index) => {
    const origin = origins.get(page.id)!
    return <div key={page.id} className="absolute" style={{ left: view.x + origin.x * view.zoom, top: view.y + origin.y * view.zoom, width: profile.widthCssPx * view.zoom }}>
      <div className="absolute flex h-7 items-center gap-1.5 text-sm" style={{ left: -PAGE_BEZEL_SIZE * view.zoom, top: -PAGE_BEZEL_SIZE * view.zoom - pageLabelSpace }}>
        {!page.cover && <span className="font-mono text-xs text-haku-secondary">{String(index + 1).padStart(2, "0")}</span>}
        <span className="max-w-60 truncate">{page.name}</span>
      </div>
      <DisplayBezel size={PAGE_BEZEL_SIZE} style={{ width: profile.widthCssPx, transform: `scale(${view.zoom})`, transformOrigin: "top left" }}><ScreenPlaceholder page={page} screen={screen} /></DisplayBezel>
    </div>
  })
}

/** The screen and its tiles follow the display's own theme, not Studio's. */
const screenTones = {
  dark: { screen: "bg-[#0b0c0e]", tile: "[--muted:#ffffff12] [--skeleton-highlight:#ffffff0f] dark:[--skeleton-highlight:#ffffff0f]" },
  light: { screen: "bg-[#f7f8fa]", tile: "[--muted:#10121412] [--skeleton-highlight:#ffffff80] dark:[--skeleton-highlight:#ffffff80]" },
}

function ScreenPlaceholder({ page, screen }: { page: LoadedScreen["pages"][number]; screen: LoadedScreen }) {
  const { configuration, orientation, profile, gutter } = screen
  const grid = withGutter(pageProfile(configuration, page, orientation) ?? profile, gutter)
  const tone = screenTones[screen.appearance]
  const tile = cn("absolute rounded-2xl", tone.tile)
  return <div className={cn("relative", tone.screen)} style={{ width: profile.widthCssPx, height: profile.heightCssPx }}>
    {page.fullPage ? <Skeleton className={cn(tile, "inset-0 rounded-none")} />
      : page.layouts[orientation]?.placements.map(({ instanceId, ...placement }) => {
        const { x, y, width, height } = gridRect(grid, placement)
        return <Skeleton key={instanceId} className={tile} style={{ left: x, top: y, width, height }} />
      })}
  </div>
}

function InspectorPlaceholders({ name, screen }: { name?: string; screen?: LoadedScreen }) {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => <Skeleton key={index} className="h-8 rounded-lg" />)
  return <aside aria-hidden className="w-[300px] shrink-0 overflow-hidden border-s border-haku-divider-subtle bg-shell p-5">
    <InspectorSections className="editor-loading-late">
      <div>
        {name === undefined ? <Skeleton className="h-7 w-40" /> : <p className="wrap-anywhere text-xl font-normal">{name}</p>}
        <Skeleton className="mt-1.5 h-3 w-28" />
      </div>
      <div className="grid gap-3"><Skeleton className="h-3 w-16" />{rows(3)}</div>
      <div className="grid gap-3"><Skeleton className="h-3 w-24" /><Skeleton className="h-14 rounded-lg" /></div>
      <div className="grid gap-3"><Skeleton className="h-3 w-14" /><Skeleton className="rounded-lg" style={{ height: 40 * (screen?.pages.length || 1) }} /></div>
    </InspectorSections>
  </aside>
}

function PhonePlaceholders({ displayId, name, screen }: { displayId: string; name?: string; screen?: LoadedScreen }) {
  const page = screen && (screen.pages.find(item => item.id === screen.configuration.homePageId) ?? screen.pages[0])
  return <>
    <div>
      {name !== undefined && <ParentCrumb to={`/displays/${displayId}`} label={name} />}
      {name === undefined && <Skeleton aria-hidden className="mb-2 h-4 w-28" />}
      <h1 className="text-2xl leading-8 font-normal">Pages</h1>
      <div aria-hidden className="editor-loading-late mt-1 flex h-9.5 items-center"><Skeleton className="h-3.5 w-44" /></div>
    </div>
    <div aria-hidden className="editor-loading-late grid gap-4">
      <Skeleton className="h-9 w-41 rounded-lg" />
      <div className="-mx-4 flex h-11 items-center gap-6 border-b border-haku-divider-subtle px-6"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-20" /></div>
      <div className="mt-2 rounded-xl border border-haku-divider-subtle bg-shell p-2">
        {screen && page ? <div className="editor-small-preview rounded-md" style={{ aspectRatio: `${screen.profile.widthCssPx} / ${screen.profile.heightCssPx}` }}>
          <div style={{ "--editor-width": screen.profile.widthCssPx } as CSSProperties}><ScreenPlaceholder page={page} screen={screen} /></div>
        </div> : <Skeleton className="aspect-5/3 rounded-md" />}
      </div>
    </div>
  </>
}
