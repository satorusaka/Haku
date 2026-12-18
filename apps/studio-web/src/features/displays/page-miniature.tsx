import { pageProfile, type V1RuntimeSnapshot } from "@haku/contracts"
import { packagesOf, widgetResources } from "@haku/browser/v3-runtime"
import { DisplayGrid, DisplaySurface, displayFirstWeekday, registerIcons } from "@haku/renderer-react"
import "@haku/renderer-react/style.css"
import { useEffect, useMemo, useState } from "react"
import { useHousehold, useHouseholdFormats } from "@/api/queries"
import { HouseholdTile } from "@/features/editor/catalog"


/** Renders one page of a published display (Home unless another is named) at its profile size, scaled to fit its box. */
export function PageMiniature({ snapshot, pageId }: { snapshot: V1RuntimeSnapshot; pageId?: string | null }) {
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
  const [width, setWidth] = useState(0)
  // The snapshot carries the drawings its icons need, as the display gets them.
  useEffect(() => { if (snapshot.icons) registerIcons(snapshot.icons) }, [snapshot.icons])
  if (!profile || !page || !layout) return <div className="grid aspect-[5/3] place-items-center text-xs text-haku-secondary">No page for this orientation</div>
  const scale = width / profile.widthCssPx
  // The page is laid out at full size and scaled down; absolute, so its size never widens the box.
  return <div ref={element => { if (element && element.clientWidth !== width) setWidth(element.clientWidth) }} aria-hidden className="relative min-w-0 overflow-hidden"
    style={{ height: width ? profile.heightCssPx * scale : undefined, aspectRatio: width ? undefined : `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
    {width > 0 && <div style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(${scale})`, transformOrigin: "top left" }}
      className="absolute top-0 left-0 [&>[data-haku-display-theme]]:size-full">
      <DisplaySurface>
        <DisplayGrid page={page} layout={layout} profile={pageProfile(configuration, page, orientation) ?? profile} renderWidget={(widget, rows, cols) => {
          const manifest = packages.get(widget.definitionId)
          const grid = pageProfile(configuration, page, orientation) ?? profile
          return manifest ? <HouseholdTile manifest={manifest} settings={widget.settings} cols={cols} rows={rows} profile={grid}
            resources={widgetResources(manifest, states.get(widget.id), widget.bindings, {},
              { settings: widget.settings, now: Date.now(), timeZone, firstWeekday })} /> : null
        }} />
      </DisplaySurface>
    </div>}
  </div>
}

