import { z } from 'zod'
import { photoSelectionSchema } from './photos.ts'
import { gridFits, isGeneratedGrid } from './grid-geometry.ts'
import { displayZoomSchema, gridProfileSchema, overlaps } from './display.ts'
import { pageProfile, pageZoomAvailable } from './page-grid.ts'
import type { FieldIssue } from './messages.ts'
import { displayEventKindNames, displayEventKinds, type DisplayEventKind } from './widgets/events.ts'
import { widgetPresetKeyPattern } from './widgets/wire.ts'

const orientation = z.enum(['landscape', 'portrait'])
const uuid = z.uuid()
const id = uuid.toLowerCase()
export const v1PageIdSchema = z.string().min(1).max(128).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const mapKey = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const setting = z.union([z.string().max(512).refine(value => !/[\p{Cs}\0]/u.test(value)), z.number(), z.boolean(), z.null(), z.array(z.string().max(64)).max(16),
  // Icons picked per option (HAK-151): up to 16 options, each named by up to 64 characters.
  z.record(z.string().min(1).max(64), z.string().max(64)).refine(value => Object.keys(value).length <= 16),
  // What a widget's photos setting shows (HAK-548).
  photoSelectionSchema])
const profile = gridProfileSchema.strict().safeExtend({
  paddingCssPx: z.int().min(0).max(1024),
  gapCssPx: z.int().min(0).max(1024),
})
const placement = z.strictObject({
  instanceId: v1PageIdSchema.transform(value => uuid.safeParse(value).success ? value.toLowerCase() : value),
  col: z.int().min(0).max(39),
  row: z.int().min(0).max(39),
  cols: z.int().min(1).max(40),
  rows: z.int().min(1).max(40),
})
const layout = z.strictObject({ type: z.literal('grid'), placements: z.array(placement).max(100) })
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
/** Paper Shaders presets offered as backgrounds (HAK-126). */
export const v1ShaderPresets = ['meshGradient', 'grainGradient', 'warp', 'dotOrbit'] as const
/** Paper Shaders image filters offered for image and Photos backgrounds (HAK-838, HAK-839). */
const v1ImageFilterPresets = ['paper', 'glass', 'halftone', 'dither', 'cmyk'] as const
/** Drawn over a background's blur and under its dim. Missing means none. */
const v1ImageFilterSchema = z.strictObject({
  preset: z.enum(v1ImageFilterPresets),
  /** How strong the paper is, or how large the glass, dots or pixels are, from 0 to 100. */
  amount: z.int().min(0).max(100).multipleOf(5),
  /** The image's own colours or two of the display's key colour. Halftone and Dither only; the others keep the image's. */
  colors: z.enum(['image', 'key']).default('image'),
})
export type V1ImageFilter = z.infer<typeof v1ImageFilterSchema>
/**
 * A page or display background (ADR-005). Image backgrounds refer to an uploaded background image; shader colours
 * default to a ramp of the display key colour when omitted.
 */
export const v1BackgroundSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('solid'), color: hexColor }),
  z.strictObject({
    type: z.literal('image'),
    imageId: id,
    fit: z.enum(['fill', 'fit']),
    /** The point kept in view when the image is cropped, from 0 to 1 on each axis. */
    focus: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
    /** A black overlay from 0 to 80 percent, for legibility. */
    dim: z.int().min(0).max(80).multipleOf(5),
    /** A Gaussian blur from 0 to 100; see `v1ImageBlurSigma`. Missing means none. */
    blur: z.int().min(0).max(100).multipleOf(5).default(0),
    filter: v1ImageFilterSchema.optional(),
  }),
  z.strictObject({
    type: z.literal('shader'),
    /** Waves was replaced by Warp; revisions published before the swap still say waves. */
    preset: z.preprocess(value => value === 'waves' ? 'warp' : value, z.enum(v1ShaderPresets)),
    colors: z.array(hexColor).min(2).max(4).nullable(),
    speed: z.number().min(0).max(2).multipleOf(0.25),
  }),
  z.strictObject({
    /** Photos from a connection, changing over time (HAK-543). Each fills the screen around its own focus point. */
    type: z.literal('photos'),
    ...photoSelectionSchema.shape,
    dim: z.int().min(0).max(80).multipleOf(5).default(0),
    blur: z.int().min(0).max(100).multipleOf(5).default(0),
    filter: v1ImageFilterSchema.optional(),
  }),
])
export type V1Background = z.infer<typeof v1BackgroundSchema>
/** The blur standard deviation at 100, as a share of the image's width. */
const blurSigmaAtFull = 0.04
/**
 * The Gaussian standard deviation of an image background's blur, in the same units as `paintedWidth`: the width the
 * image is drawn at. The server blurs its copy for displays in rendition pixels and Studio previews with a CSS blur in
 * CSS pixels; both scale with the image, so the two look the same at any size, crop or fit.
 */
export function v1ImageBlurSigma(blur: number, paintedWidth: number) {
  return (Math.min(100, Math.max(0, blur)) / 100) * blurSigmaAtFull * paintedWidth
}
/** A page's surface and rendering mode, overriding the display's settings when published (ADR-027). */
const pageAppearance = z.strictObject({
  surface: z.enum(['solid', 'glass']).optional(),
  rendering: z.enum(['fullColor', 'tinted']).optional(),
})
const v1BindingListSchema = z.array(id).min(1).refine(ids => new Set(ids).size === ids.length, 'Bind each resource once.')
/**
 * An input that follows the household's default for its capability (P-HAK-17): the calendars (with the holidays
 * calendar), the weather source or the media player. Publish binds what the default is then, and the server publishes
 * again when the default changes.
 */
export const v1HouseholdBinding = 'household'
export type V1Binding = string | string[] | null

/** Whether an input follows the household's default rather than naming resources. */
export function v1FollowsHousehold(binding: V1Binding | undefined): binding is typeof v1HouseholdBinding {
  return binding === v1HouseholdBinding
}

/** The resources bound to one input, in order: none, one, or a multi-resource input's list. Household is none here. */
export function v1BoundResourceIds(binding: V1Binding | undefined): string[] {
  if (!binding || v1FollowsHousehold(binding)) return []
  return typeof binding === 'string' ? [binding] : binding
}

const bindings = z.record(mapKey, z.union([id, v1BindingListSchema, z.literal(v1HouseholdBinding)]).nullable()).refine(value => Object.keys(value).length <= 32)
const settings = z.record(mapKey, setting).refine(value => Object.keys(value).length <= 32)
/** The complication chosen for one slot of a Full Page widget (doc 29), with its own settings and bindings. */
const complication = z.strictObject({ id, definitionId: id, settings, bindings })
const entryName = z.string().max(120).refine(value => value.trim().length > 0 && !/[\p{Cc}\p{Cs}]/u.test(value), 'Use a visible name.')
/**
 * The Owner's name and colour for entries of a list input (HAK-481), by input key and then bound resource id. `color` is
 * one of the categorical entry colours (amber, blue, red, green, purple, teal, pink, grey). Absent values keep the
 * resource's name and the colour of its place in the list.
 */
export const v1InputEntriesSchema = z.record(mapKey, z.record(id, z.strictObject({
  name: entryName.optional(),
  color: z.enum(['amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey']).optional(),
})).refine(value => Object.keys(value).length <= 32)).refine(value => Object.keys(value).length <= 32)
export type V1InputEntries = z.infer<typeof v1InputEntriesSchema>

const widget = z.strictObject({
  id,
  definitionId: id,
  /**
   * The resource each input shows. An input that takes several resources (a package input with `multiple`) holds them as
   * an ordered list, each once (no limit unless the input sets `max`); the order picks each one's place in the combined report.
   */
  bindings,
  settings,
  /** Per-entry names and colours of the widget's list inputs (HAK-481), by input key and resource id. */
  inputEntries: v1InputEntriesSchema.optional(),
  /**
   * The preset the widget was added from (HAK-491), by its key in the widget's package, so Studio keeps listing the
   * resources that suit it first. Only Studio reads it; a key the package no longer offers just loses those hints.
   */
  preset: z.string().regex(widgetPresetKeyPattern).optional(),
  /** A Full Page widget's complications, by slot (doc 29). Only a Full Page page's widget has them. */
  complications: z.record(mapKey, complication).refine(value => Object.keys(value).length <= 8).optional(),
})
const page = z.strictObject({
  id: v1PageIdSchema,
  name: z.string().min(1).max(120).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value)),
  /** Null shows the display's background from its settings. */
  background: v1BackgroundSchema.nullable(),
  /** Omitted when the page follows the display. */
  appearance: pageAppearance.optional(),
  /** The page's own zoom, with its own grid from the display's screen (ADR-028). Omitted when the page follows the display. */
  zoom: displayZoomSchema.optional(),
  widgets: z.array(widget).max(100),
  layouts: z.partialRecord(orientation, layout),
  /**
   * A Full Page page (doc 29, doc 32): its one widget fills the screen in every orientation with the widget's page layout
   * for the display's size class, so its grid layouts hold no placements.
   */
  fullPage: z.strictObject({ instanceId: id }).optional(),
  /**
   * A cover page (doc 29, HAK-326): a Full Page page the display shows above its pages for this event kind, with the
   * kind's resource filling the widget's presenting input. It is published with the pages but never in the page order.
   */
  cover: z.enum(displayEventKindNames as [DisplayEventKind, ...DisplayEventKind[]]).optional(),
})

export const v1ConfigurationSchema = z.strictObject({
  formatVersion: z.literal(1),
  defaultOrientation: orientation,
  profiles: z.partialRecord(orientation, profile),
  pages: z.array(page).max(32),
  pageOrder: z.array(v1PageIdSchema).max(32),
  homePageId: v1PageIdSchema.nullable(),
  /**
   * Retired: the display-wide background is a display setting now. Revisions published before kept it here; it is
   * ignored, and new configurations leave it out.
   */
  background: v1BackgroundSchema.nullable().optional(),
})

export type V1Configuration = z.infer<typeof v1ConfigurationSchema>

export const v1DraftParkingSchema = z.array(z.strictObject({
  instanceId: id,
  orientation,
  // Where someone put it on the work board. A widget a refit left out has no position until then: it needs a place.
  x: z.int().min(-100000).max(100000).optional(),
  y: z.int().min(-100000).max(100000).optional(),
  // The footprint the widget had when it was unplaced, so it keeps its size off the page and when placed again.
  cols: z.int().min(1).max(40).optional(),
  rows: z.int().min(1).max(40).optional(),
})).max(200).refine(items => new Set(items.map(item => item.orientation + ':' + item.instanceId)).size === items.length,
  'Use one parked position per widget and orientation.')

export type V1DraftParking = z.infer<typeof v1DraftParkingSchema>

/**
 * Issues that block publishing. Publishing also requires each enabled orientation's layouts and generated grids;
 * an already published revision is checked without those, so revisions saved before grids were generated still run.
 */
export function v1PublicationIssues(config: V1Configuration, requireEnabledLayouts = false, requireGeneratedGrids = requireEnabledLayouts): FieldIssue[] {
  const issues: FieldIssue[] = []
  const add = (path: string, code: string, message: string) => {
    if (issues.length < 100) issues.push({ path, code, message })
  }
  if (new Set(config.pages.map(page => page.id)).size !== config.pages.length) add('/configuration/pages', 'DUPLICATE_PAGE', 'Page IDs must be unique.')
  // Cover pages show only for their event, so they are neither Home nor in the page order.
  const pages = new Set(config.pages.filter(page => !page.cover).map(page => page.id))
  if (config.homePageId === null || !pages.has(config.homePageId)) {
    add('/configuration/homePageId', 'INVALID_HOME', 'Select a Home page that exists in this display.')
  }
  if (config.pageOrder.length !== pages.size || new Set(config.pageOrder).size !== pages.size
    || config.pageOrder.some(id => !pages.has(id))) {
    add('/configuration/pageOrder', 'INVALID_PAGE_ORDER', 'Page order must contain each page exactly once, without cover pages.')
  }
  const covered = new Set<string>()
  if (!config.profiles[config.defaultOrientation]) {
    add('/configuration/defaultOrientation', 'MISSING_PROFILE', 'Define the grid profile for the default orientation.')
  }
  for (const direction of orientation.options) {
    const profile = config.profiles[direction]
    if (requireGeneratedGrids && profile && !isGeneratedGrid(profile)) {
      add(`/configuration/profiles/${direction}`, 'GRID_MISMATCH', 'Use the grid generated for this screen size and zoom.')
    }
  }

  const instanceIds = new Set<string>()
  let count = 0
  for (const [pageIndex, page] of config.pages.entries()) {
    const pagePath = `/configuration/pages/${pageIndex}`
    const pageWidgets = new Set(page.widgets.map(widget => widget.id))
    for (const [widgetIndex, widget] of page.widgets.entries()) {
      count++
      if (instanceIds.has(widget.id)) add(`${pagePath}/widgets/${widgetIndex}/id`, 'DUPLICATE_WIDGET', 'Widget IDs must be unique.')
      instanceIds.add(widget.id)
    }

    if (page.fullPage) {
      if (page.widgets.length !== 1 || page.widgets[0]!.id !== page.fullPage.instanceId) {
        add(`${pagePath}/fullPage`, 'INVALID_FULL_PAGE', 'A Full Page page holds its one widget and nothing else.')
      }
    }
    if (page.cover) {
      if (!page.fullPage) add(`${pagePath}/cover`, 'COVER_FULL_PAGE', 'A cover page shows one Full Page widget.')
      if (covered.has(page.cover)) add(`${pagePath}/cover`, 'DUPLICATE_COVER', 'Publish one cover for each event.')
      covered.add(page.cover)
    }
    for (const [widgetIndex, widget] of page.widgets.entries()) {
      if (widget.complications && Object.keys(widget.complications).length && page.fullPage?.instanceId !== widget.id) {
        add(`${pagePath}/widgets/${widgetIndex}/complications`, 'SLOT_PAGE_ONLY', 'Choose complications for a Full Page widget only.')
      }
    }

    if (page.zoom !== undefined && !pageZoomAvailable(config, page.zoom)) {
      add(`${pagePath}/zoom`, 'PAGE_ZOOM_UNAVAILABLE', 'Choose a zoom this screen has a grid for.')
    }
    for (const direction of orientation.options) {
      const layout = page.layouts[direction]
      const profile = pageProfile(config, page, direction)
      const path = `${pagePath}/layouts/${direction}`
      if (!layout) {
        if (direction === config.defaultOrientation || (requireEnabledLayouts && profile)) {
          add(path, 'MISSING_LAYOUT', 'Provide a layout for this enabled orientation.')
        }
        continue
      }
      if (!profile) {
        add(path, 'MISSING_PROFILE', 'Provide a grid profile for this layout.')
        continue
      }
      if (page.fullPage) {
        if (layout.placements.length) add(`${path}/placements`, 'INVALID_PLACEMENT', 'A Full Page page has no grid placements.')
        continue
      }
      const placed = new Set<string>()
      const inBounds: z.infer<typeof placement>[] = []
      for (const [index, widget] of layout.placements.entries()) {
        const location = `${path}/placements/${index}`
        if (!pageWidgets.has(widget.instanceId) || placed.has(widget.instanceId)) {
          add(location, 'INVALID_PLACEMENT', 'Place each widget on its own page once.')
        }
        placed.add(widget.instanceId)
        if (!gridFits(profile, widget)) {
          add(location, 'OUT_OF_BOUNDS', 'Keep this placement within the grid.')
        } else {
          if (inBounds.some(other => overlaps(other, widget))) add(location, 'OVERLAPPING_PLACEMENT', 'Placements cannot overlap.')
          inBounds.push(widget)
        }
      }
    }
  }
  if (count > 100) add('/configuration/pages', 'TOO_MANY_WIDGETS', 'A display can contain up to 100 widget instances.')
  return issues
}

/** The id of the cover page publishing adds for a kind with a built-in cover. */
export const builtInCoverId = (kind: DisplayEventKind) => `built-in-cover:${kind}`
/** Its widget's instance id: fixed per kind (ids are per display), so grants and bindings stay put across publishes. */
const builtInWidgetId = (kind: DisplayEventKind) => `00000000-0000-4000-8000-${String(displayEventKindNames.indexOf(kind) + 1).padStart(12, '0')}`
const builtInIds = new Set(displayEventKindNames.map(builtInCoverId))
export const isBuiltInCover = (page: { id: string }) => builtInIds.has(page.id)

/**
 * Publishing gives each event kind with a built-in cover (Now playing for media) a cover page when the display has none
 * of its own (doc 35, HAK-417), so a playing player covers every display without anyone adding a cover. `definitionFor`
 * gives the installed definition id of a widget key, if any; a page past the page limit is left out.
 */
export function withBuiltInCovers(configuration: V1Configuration, definitionFor: (key: string) => string | undefined): V1Configuration {
  const covered = new Set(configuration.pages.flatMap(page => page.cover ? [page.cover] : []))
  const added: V1Configuration['pages'] = []
  for (const kind of displayEventKindNames) {
    const key = (displayEventKinds[kind] as { builtInCover?: string }).builtInCover
    const definitionId = key && !covered.has(kind) ? definitionFor(key) : undefined
    if (!definitionId) continue
    if (configuration.pages.length + added.length >= 32) break
    const id = builtInCoverId(kind), instanceId = builtInWidgetId(kind)
    added.push({
      id, name: displayEventKinds[kind].title, background: null, cover: kind, fullPage: { instanceId },
      widgets: [{ id: instanceId, definitionId, settings: {}, bindings: {} }],
      layouts: Object.fromEntries((['landscape', 'portrait'] as const).filter(side => configuration.profiles[side]).map(side => [side, { type: 'grid' as const, placements: [] }])),
    })
  }
  return added.length ? { ...configuration, pages: [...configuration.pages, ...added] } : configuration
}

/** What a person published, without the built-in cover pages publishing added (Studio shows and edits only these). */
export function withoutBuiltInCovers(configuration: V1Configuration): V1Configuration {
  return configuration.pages.some(isBuiltInCover) ? { ...configuration, pages: configuration.pages.filter(page => !isBuiltInCover(page)) } : configuration
}

/**
 * The widgets of a page that no layout the display uses has a place for: they are on the work board, outside the pages
 * (HAK-730). A widget placed in one of two layouts isn't: it shows in that one.
 */
export function workBoardWidgets(configuration: Pick<V1Configuration, 'profiles'>, page: V1Configuration['pages'][number]) {
  if (page.fullPage) return []
  const placed = new Set(orientation.options.flatMap(side =>
    configuration.profiles[side] ? page.layouts[side]?.placements.map(item => item.instanceId) ?? [] : []))
  return page.widgets.filter(widget => !placed.has(widget.id))
}

/** What publishing shows: the draft without its work board. Returns the same object when the board is empty. */
export function withoutWorkBoard(configuration: V1Configuration): V1Configuration {
  let changed = false
  const pages = configuration.pages.map(page => {
    const board = new Set(workBoardWidgets(configuration, page))
    if (!board.size) return page
    changed = true
    return { ...page, widgets: page.widgets.filter(widget => !board.has(widget)) }
  })
  return changed ? { ...configuration, pages } : configuration
}

/**
 * Takes out every widget and complication that `removed` names, such as those of a built-in Haku no longer ships or of
 * an extension being removed, with their placements. A Full Page page whose widget is gone becomes an empty page (so Home and the page order
 * still hold), and a cover page whose widget is gone is dropped. Returns the same object when nothing is gone.
 */
export function withoutRemovedWidgets(configuration: V1Configuration, removed: (item: { id: string; definitionId: string }) => boolean): V1Configuration {
  let changed = false
  const pages: V1Configuration['pages'] = []
  for (const page of configuration.pages) {
    const gone = new Set(page.widgets.filter(removed).map(widget => widget.id))
    const complicated = page.widgets.some(widget => Object.values(widget.complications ?? {}).some(removed))
    if (!gone.size && !complicated) {
      pages.push(page)
      continue
    }
    changed = true
    if (page.cover && page.fullPage && gone.has(page.fullPage.instanceId)) continue
    const { fullPage, ...rest } = page
    const keepsFullPage = fullPage && !gone.has(fullPage.instanceId)
    pages.push({
      ...rest,
      ...(keepsFullPage ? { fullPage } : {}),
      widgets: page.widgets.filter(widget => !gone.has(widget.id)).map(widget => {
        if (!widget.complications) return widget
        const complications = Object.fromEntries(Object.entries(widget.complications).filter(([, item]) => !removed(item)))
        return { ...widget, complications }
      }),
      layouts: Object.fromEntries(Object.entries(page.layouts).map(([side, layout]) =>
        [side, { ...layout, placements: layout.placements.filter(item => !gone.has(item.instanceId)) }])),
    })
  }
  return changed ? { ...configuration, pages } : configuration
}
