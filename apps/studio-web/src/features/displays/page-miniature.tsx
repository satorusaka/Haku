import { gridPitch, pageProfile, type V1RuntimeSnapshot } from "@haku/contracts"
import { packagesOf, widgetResources } from "@haku/browser/v3-runtime"
import { DisplayGrid, DisplaySurface, displayFirstWeekday, registerIcons } from "@haku/renderer-react"
import "@haku/renderer-react/style.css"
import { useCallback, useEffect, useMemo, useState } from "react"
import { backgroundImageUrl } from "@/api/client"
import { useDisplaySettings, useHousehold, useHouseholdFormats } from "@/api/queries"
import { HouseholdTile } from "@/features/editor/catalog"
import { pageStyle } from "@/features/editor/model"
import { editorStyle } from "./display-settings"

/**
 * Renders one page of a published display (Home unless another is named) at its profile size, scaled to fit its box, in
 * the display's own appearance and background.
 */
export function PageMiniature({ displayId, snapshot, pageId }: { displayId: string; snapshot: V1RuntimeSnapshot; pageId?: string | null }) {
  const { configuration } = snapshot
  const orientation = configuration.defaultOrientation
  const profile = configuration.profiles[orientation]
  const page = configuration.pages.find(item => item.id === (pageId ?? configuration.homePageId)) ?? configuration.pages[0]
  const layout = page?.layouts[orientation]
  const states = new Map(snapshot.widgets.map(widget => [widget.instanceId, widget]))
  // Histories and calendar ranges are read on request; the wall leaves those inputs loading. An unbound optional
  // calendar draws its dates (HAK-353).
  const packages = useMemo(() => packagesOf(snapshot), [snapshot])
  const timeZone = useHousehold().data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const firstWeekday = displayFirstWeekday(useHouseholdFormats())
  const settings = useDisplaySettings(displayId)
  const [width, setWidth] = useState(0)
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // The snapshot carries the drawings its icons need, as the display gets them.
  useEffect(() => { if (snapshot.icons) registerIcons(snapshot.icons) }, [snapshot.icons])
  if (!profile || !page || !layout) return <div className="grid aspect-[5/3] place-items-center text-xs text-haku-secondary">No page for this orientation</div>
  const grid = pageProfile(configuration, page, orientation) ?? profile
  const style = settings.data && { ...pageStyle(editorStyle(settings.data), page), cellPitch: gridPitch(grid) }
  const scale = width / profile.widthCssPx
  // The page is laid out at full size and scaled down; absolute, so its size never widens the box.
  return <div ref={measure} aria-hidden className="relative min-w-0 overflow-hidden"
    style={{ height: width ? profile.heightCssPx * scale : undefined, aspectRatio: width ? undefined : `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
    {/* Waits for the settings, so a light display never flashes dark. */}
    {width > 0 && !settings.isPending && <div style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(${scale})`, transformOrigin: "top left" }}
      className="absolute top-0 left-0 [&>[data-haku-display-theme]]:size-full">
      <DisplaySurface style={style}>
        <DisplayGrid page={page} layout={layout} profile={grid} background={page.background ?? settings.data?.settings.background ?? null}
          imageUrl={backgroundImageUrl} backgroundPaused renderWidget={(widget, rows, cols) => {
          const manifest = packages.get(widget.definitionId)
          return manifest ? <HouseholdTile manifest={manifest} settings={widget.settings} cols={cols} rows={rows} profile={grid}
            resources={widgetResources(manifest, states.get(widget.id), widget.bindings, {},
              { settings: widget.settings, now: Date.now(), timeZone, firstWeekday })} /> : null
        }} />
      </DisplaySurface>
    </div>}
  </div>
}

