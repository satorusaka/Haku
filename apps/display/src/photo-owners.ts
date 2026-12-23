import { gridRect } from '@haku/contracts'
import type { DisplayPhotos, GridProfile, PhotoSelection, V1Background, V1Configuration } from '@haku/contracts'
import { chosenPhotos, type WidgetManifest } from '@haku/contracts/widgets'

// What on a display shows photos (HAK-546, HAK-548): its own background, each page's, and each Photos widget. Every one
// plays by itself, at the size of its own box.

type Page = Pick<V1Configuration['pages'][number], 'id' | 'background' | 'widgets' | 'layouts' | 'fullPage'>
type Size = { width: number; height: number }
/** The display's own background is '', a page's has the page's id and a widget its own id. */
export type PhotoOwner = string
export type PhotosShown = {
  owner: PhotoOwner
  photos: PhotoSelection
  blur: number
  box: Size
  /** The server's list of its photos, once there is one. */
  list?: { playlistId: string; version: number }
  /** Set for a widget, which has a shuffle of its own. */
  widgetId?: string
}

export function photosShown<P extends Page>({ background, pages, packages, sources, orientation, screen, profileOf }: {
  background: V1Background | null
  pages: readonly P[]
  packages: ReadonlyMap<string, Pick<WidgetManifest, 'settings'>>
  sources: DisplayPhotos | undefined
  orientation: 'landscape' | 'portrait'
  screen: Size
  profileOf: (page: P) => GridProfile
}): PhotosShown[] {
  const behind = (pageId: string | null, own: V1Background | null): PhotosShown[] => own?.type !== 'photos' ? [] : [{
    owner: pageId ?? '', photos: own, blur: own.blur, box: screen, list: sources?.backgrounds.find(item => item.pageId === pageId),
  }]
  return [...behind(null, background), ...pages.flatMap(page => [...behind(page.id, page.background), ...page.widgets.flatMap((widget): PhotosShown[] => {
    const manifest = packages.get(widget.definitionId)
    const photos = manifest && chosenPhotos(manifest, widget.settings)
    if (!photos) return []
    const placement = page.layouts[orientation]?.placements.find(item => item.instanceId === widget.id)
    const box = page.fullPage?.instanceId === widget.id ? screen : placement && gridRect(profileOf(page), placement)
    if (!box) return []
    return [{ owner: widget.id, photos, blur: 0, box: { width: box.width, height: box.height }, list: sources?.widgets.find(item => item.widgetId === widget.id), widgetId: widget.id }]
  })])]
}

/**
 * Whose photos are on screen with a page, or with the display's settings when there is none. A Full Page widget that
 * asks for the theme or a shader behind it (HAK-569) replaces the page's background, so that one's photos rest.
 */
export function photosOnPage(page: Page | undefined, packages: ReadonlyMap<string, Pick<WidgetManifest, 'layouts'>>): PhotoOwner[] {
  if (!page) return ['']
  const filling = page.widgets.find(widget => widget.id === page.fullPage?.instanceId)
  const layouts = filling && packages.get(filling.definitionId)?.layouts.filter(layout => layout.footprint === 'page')
  const replaced = !!layouts?.length && layouts.every(layout => layout.background && layout.background !== 'page')
  return [...(replaced ? [] : [page.background ? page.id : '']), ...page.widgets.map(widget => widget.id)]
}
