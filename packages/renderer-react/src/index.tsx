import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react'
import { gridPitch, gridRect } from '@haku/contracts'
import { BackgroundShade, DisplayBackground, useBackdropTone, type BackgroundImageUrl, type BackgroundPhoto } from './display/background.tsx'
import { WidgetBackgroundLayer, type WidgetBackground } from './widgets/page-background.tsx'
import { StyleContext, StyledSurface, useDisplayStyle } from './display/surface.tsx'
import { defaultDisplayStyle, styleVariables, type DisplayStyle } from './display/style.ts'
import type { GridProfile, V1Background, V1Configuration } from '@haku/contracts'

type Page = V1Configuration['pages'][number]
type Layout = NonNullable<Page['layouts']['landscape']>
export type DisplayWidget = Page['widgets'][number]

/** When and where the photo behind the page was taken, for a widget that captions it; undefined without a Photos background. */
export const PagePhotoContext = createContext<Pick<BackgroundPhoto, 'takenAt' | 'place' | 'album'> | undefined>(undefined)
export const usePagePhoto = () => useContext(PagePhotoContext)

/** A display surface in the given style; by default the reference style (Solid, Dark, 100%). */
export function DisplaySurface({ theme, style, children }: { theme?: 'dark' | 'light'; style?: DisplayStyle; children: ReactNode }) {
  const resolved = style ?? { ...defaultDisplayStyle, ...(theme ? { appearance: theme } : {}) }
  return <StyledSurface style={resolved}>{children}</StyledSurface>
}

export function DisplayGrid({ page, layout, profile, renderWidget, background: wallpaper = page.background, backdrop: seen = wallpaper, widgetBackground, imageUrl, photo, transparent, backgroundPaused, backgroundStill, blurInBrowser, shade }: {
  page: Page
  layout: Layout | undefined
  profile: GridProfile
  renderWidget: (widget: DisplayWidget, rows: number, cols: number) => ReactNode
  /** The background to show: the page's, or the display default when the page has none. */
  background?: V1Background | null
  /**
   * The background the widgets are seen on, when it is drawn behind the grid instead (`transparent`): bare tiles take
   * their text colours from it (ADR-032 amendment, bare tiles). The grid's own background by default.
   */
  backdrop?: V1Background | null
  /**
   * The background the page's Full Page widget asks for (HAK-569): drawn instead of the page's, never over it. With
   * `transparent` the host draws it behind the grid.
   */
  widgetBackground?: WidgetBackground
  /** Loads image backgrounds; without it they show the canvas colour. */
  imageUrl?: BackgroundImageUrl
  /** The photo a Photos background shows now. */
  photo?: BackgroundPhoto
  /** Leaves the canvas unpainted, for a background drawn behind the grid instead. */
  transparent?: boolean
  /** Holds a shader background on its frame while the page moves or is off screen. */
  backgroundPaused?: boolean
  /** For previews: a shader background is a picture while true, and moves while false (see DisplayBackground). */
  backgroundStill?: boolean
  /** Blurs an image background with CSS, for Studio's live preview, instead of loading the server's blurred copy. */
  blurInBrowser?: boolean
  /** The page shows text right on its background (`showsTextOnBackground`), so a light one is shaded for it. */
  shade?: boolean
}) {
  const background = widgetBackground ? null : wallpaper, backdrop = widgetBackground ? null : seen
  const widgets = new Map(page.widgets.map(widget => [widget.id, widget]))
  const placements = [...(layout?.placements ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  // The grid sets the cell pitch (ADR-028): type, spacing and touch targets scale with this profile's cells.
  const surface = useDisplayStyle()
  const tone = useBackdropTone(backdrop, imageUrl, surface, photo)
  // The same object while nothing in it changes: a new one redraws every widget on the page, memoised or not.
  const pitch = gridPitch(profile)
  const style = useMemo(() => ({ ...surface, cellPitch: pitch, backdrop: tone }), [surface, pitch, tone])
  // Kept while the photo stays, for the same reason.
  const behind = backdrop?.type === 'photos' ? photo : undefined
  const { src, takenAt, place, album } = behind ?? {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const details = useMemo(() => behind && { ...(takenAt ? { takenAt } : {}), ...(place ? { place } : {}), ...(album ? { album } : {}) }, [src, takenAt, place, album])
  return <StyleContext.Provider value={style}><PagePhotoContext.Provider value={details}><section className="hd-grid" aria-label={page.name} data-transparent={transparent || undefined} style={{
    ...styleVariables(style) as CSSProperties,
    width: profile.widthCssPx, height: profile.heightCssPx,
  }}>
    {widgetBackground && !transparent && <WidgetBackgroundLayer background={widgetBackground} paused={backgroundPaused} still={backgroundStill} />}
    <DisplayBackground background={background} screenCssPx={{ width: profile.widthCssPx, height: profile.heightCssPx }} imageUrl={imageUrl} photo={photo} paused={backgroundPaused} still={backgroundStill} blurInBrowser={blurInBrowser} />
    {shade && background && <BackgroundShade background={background} imageUrl={imageUrl} photo={photo} />}
    {/* A Full Page page's one widget fills the screen (doc 29); renderWidget gets 0×0 for it. */}
    {page.fullPage && widgets.get(page.fullPage.instanceId) && <div className="hd-placement" style={{ left: 0, top: 0, width: profile.widthCssPx, height: profile.heightCssPx }}>
      {renderWidget(widgets.get(page.fullPage.instanceId)!, 0, 0)}
    </div>}
    {!page.fullPage && placements.map(placement => {
      const widget = widgets.get(placement.instanceId)
      if (!widget) return null
      const { x, y, width, height } = gridRect(profile, placement)
      return <div key={widget.id} className="hd-placement" style={{ left: x, top: y, width, height }}>
        {renderWidget(widget, placement.rows, placement.cols)}
      </div>
    })}
  </section></PagePhotoContext.Provider></StyleContext.Provider>
}


export { clockTime, displayFirstWeekday, householdFormats, type DisplayFormats } from './display/formats.ts'
export { StyledSurface, useDisplayStyle } from './display/surface.tsx'
export { BackgroundShade, DisplayBackground, ImageFilterLayer, useBackdropTone } from './display/background.tsx'
export { sampleImageColor } from './display/image-color.ts'
export { WidgetBackgroundLayer, type WidgetBackground } from './widgets/page-background.tsx'
export type { BackgroundImageUrl, BackgroundPhoto } from './display/background.tsx'
export type { ImageFilter, ImageSize } from './display/background.ts'
export { backdropTone, keyRamp, coverSize, paintedWidth, shaderAnimates, shaderFallback, shaderFrame } from './display/background.ts'
export { defaultDisplayStyle, referenceCellPitch, squircleCornerBoost, styleVariables, supportsSquircleCorners, tintColor, typeRoles } from './display/style.ts'
export type { Appearance, Backdrop, DisplayStyle, RenderingMode, Surface, TypeRole } from './display/style.ts'
/** The Material Symbols the renderer bundles, by name, and Studio's suggested icons (ADR-037). */
export { iconData, iconsVersion, namedIcons as bundledIcons, registerIcons, subscribeIcons } from './display/icons.ts'
export { suggestedIcons } from './display/icon-sources.ts'
export { extensionImage, registerImages, subscribeImages } from './display/extension-images.ts'
export type { BundledIconName, IconData, IconWeight } from './display/icons.ts'
export { HakuIcon } from './display/haku-icon.tsx'
