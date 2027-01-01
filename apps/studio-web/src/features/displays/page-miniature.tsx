import { gridPitch, pageProfile, withGutter, type V1RuntimeSnapshot } from "@haku/contracts"
import { chosenPhotos } from "@haku/contracts/widgets"
import { complicationPackagesOf, packagesOf, serverAsset, slotFills, undrawnName, widgetResources } from "@haku/browser/widget-runtime"
import { DisplayGrid, DisplaySurface, displayFirstWeekday, registerIcons, registerImages } from "@haku/renderer-react"
import { showsTextOnBackground, StillWidgets, widgetBackground } from "@haku/renderer-react/widgets"
import "@haku/renderer-react/style.css"
import { memo, useEffect } from "react"
import { backgroundImageUrl } from "@/api/client"
import { useDisplaySettings, useHousehold, useHouseholdFormats } from "@/api/queries"
import { useBackgroundPhoto, useSelectionPhoto } from "@/features/backgrounds/photo-data"
import { HouseholdTile, tileEnvironment, UndrawnTile } from "@/features/editor/catalog"
import { pageStyle } from "@/features/editor/model"
import { cn } from "@/lib/utils"
import { editorStyle } from "./display-settings"

/**
 * Renders one page of a published display (Home unless another is named) at its profile size, scaled to fit its box, in
 * the display's own appearance and background. Memoised: with the same snapshot it isn't drawn again.
 */
export const PageMiniature = memo(function PageMiniature({ displayId, snapshot, pageId, moving = false }: {
  displayId: string; snapshot: V1RuntimeSnapshot; pageId?: string | null
  /** Lists and long titles loop as on the display. For one large preview, never for many small ones (HAK-700). */
  moving?: boolean
}) {
  const { configuration } = snapshot
  const orientation = configuration.defaultOrientation
  const profile = configuration.profiles[orientation]
  const page = configuration.pages.find(item => item.id === (pageId ?? configuration.homePageId)) ?? configuration.pages[0]
  const layout = page?.layouts[orientation]
  const states = new Map(snapshot.widgets.map(widget => [widget.instanceId, widget]))
  // Histories and calendar ranges are read on request; the wall leaves those inputs loading. An unbound optional
  // calendar draws its dates (HAK-353).
  const packages = packagesOf(snapshot)
  const complications = complicationPackagesOf(snapshot)
  const timeZone = useHousehold().data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const firstWeekday = displayFirstWeekday(useHouseholdFormats())
  const settings = useDisplaySettings(displayId)
  const background = page?.background ?? settings.data?.settings.background ?? null
  const photo = useBackgroundPhoto(background, profile ?? { widthCssPx: 0, heightCssPx: 0 })
  // A Full Page widget's own background replaces the page's (HAK-569).
  const filling = page?.fullPage && page.widgets.find(widget => widget.id === page.fullPage!.instanceId)
  const fillingManifest = filling && packages.get(filling.definitionId)
  const fillingPhoto = useSelectionPhoto(fillingManifest ? chosenPhotos(fillingManifest, filling.settings) : null,
    { width: profile?.widthCssPx ?? 0, height: profile?.heightCssPx ?? 0 })
  // The snapshot carries the drawings its icons need, as the display gets them.
  useEffect(() => { if (snapshot.icons) registerIcons(snapshot.icons) }, [snapshot.icons])
  useEffect(() => { if (snapshot.images) registerImages(snapshot.images) }, [snapshot.images])
  if (!profile || !page || !layout) return <div className="grid aspect-[5/3] place-items-center text-xs text-haku-secondary">No page for this orientation</div>
  const own = pageProfile(configuration, page, orientation) ?? profile
  const grid = page.fullPage || !settings.data ? own : withGutter(own, settings.data.settings.gutter)
  const style = settings.data && { ...pageStyle(editorStyle(settings.data), page), cellPitch: gridPitch(grid) }
  const ownBackground = fillingManifest && widgetBackground({ manifest: fillingManifest, env: tileEnvironment(grid, 0, 0), settings: filling.settings,
    resources: widgetResources(fillingManifest, states.get(filling.id), filling.bindings), photo: fillingPhoto, resolveAsset: serverAsset })
  // The page is laid out at full size and scaled down; absolute, so its size never widens the box. CSS works the scale
  // out from the box's own width: a measured width could go stale and leave the page narrower than its box. The
  // tangent of the arctangent divides one length by another, which calc() can't do in every browser yet.
  // A still page goes without the Glass blur, which can't be seen this small: each blurred tile is a layer of its own at
  // the page's full size, and a display's pages together take more memory than an iPhone gives a tab.
  return <div aria-hidden className={cn("@container relative min-w-0 overflow-hidden", !moving && "[&_.hw]:[--hw-blur:none]!")} style={{ aspectRatio: `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
    {/* Waits for the settings, so a light display never flashes dark. */}
    {!settings.isPending && <div style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(tan(atan2(100cqw, ${profile.widthCssPx}px)))` }}
      className="absolute top-0 left-0 origin-top-left [&>[data-haku-display-theme]]:size-full">
      <StillWidgets still={!moving}><DisplaySurface style={style}>
        <DisplayGrid page={page} layout={layout} profile={grid} background={background} widgetBackground={ownBackground}
          shade={showsTextOnBackground(page, layout.placements, id => packages.get(id))}
          imageUrl={backgroundImageUrl} photo={photo} backgroundStill renderWidget={(widget, rows, cols) => {
          const manifest = packages.get(widget.definitionId)
          return manifest ? <HouseholdTile manifest={manifest} settings={widget.settings} cols={cols} rows={rows} profile={grid}
            slots={slotFills(widget, complications, id => states.get(id))}
            resources={widgetResources(manifest, states.get(widget.id), widget.bindings, {},
              { settings: widget.settings, now: Date.now(), timeZone, firstWeekday })} /> : <UndrawnTile name={undrawnName(snapshot.definitions, widget)} cols={cols} rows={rows} profile={grid} />
        }} />
      </DisplaySurface></StillWidgets>
    </div>}
  </div>
})
