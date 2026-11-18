import { z } from 'zod'
import { footprintSchema, idSchema, widgetDefinitionSchema, widgetInstanceSchema } from './widget.ts'

const orientationSchema = z.enum(['landscape', 'portrait'])
const gridProfileSchema = footprintSchema.extend({
  widthCssPx: z.int().positive(),
  heightCssPx: z.int().positive(),
  paddingCssPx: z.int().nonnegative(),
  gapCssPx: z.int().nonnegative(),
}).refine((profile) => (
  profile.widthCssPx > 2 * profile.paddingCssPx + (profile.cols - 1) * profile.gapCssPx
  && profile.heightCssPx > 2 * profile.paddingCssPx + (profile.rows - 1) * profile.gapCssPx
), 'Grid padding and gaps must leave room for cells.')

const placementSchema = footprintSchema.extend({
  instanceId: idSchema,
  col: z.int().nonnegative(),
  row: z.int().nonnegative(),
})
const gridLayoutSchema = z.strictObject({ type: z.literal('grid'), placements: z.array(placementSchema) })
const pageSchema = z.strictObject({
  id: idSchema,
  title: z.string().min(1),
  background: z.strictObject({ type: z.literal('solid'), color: z.string().min(1) }).nullable(),
  widgets: z.array(widgetInstanceSchema),
  layouts: z.partialRecord(orientationSchema, gridLayoutSchema),
})
const displayConfigSchema = z.strictObject({
  defaultOrientation: orientationSchema,
  profiles: z.partialRecord(orientationSchema, gridProfileSchema),
  pages: z.array(pageSchema).min(1),
  pageOrder: z.array(idSchema),
  homePageId: idSchema,
})

export type GridProfile = z.infer<typeof gridProfileSchema>
export type GridLayout = z.infer<typeof gridLayoutSchema>
export type Page = z.infer<typeof pageSchema>
type Placement = z.infer<typeof placementSchema>

function overlaps(a: Placement, b: Placement): boolean {
  return a.col < b.col + b.cols && b.col < a.col + a.cols
    && a.row < b.row + b.rows && b.row < a.row + a.rows
}

export const publishedDisplaySchema = z.strictObject({
  version: z.literal(1),
  displayId: idSchema,
  revisionId: idSchema,
  publishedAt: z.iso.datetime(),
  config: displayConfigSchema,
  definitions: z.array(widgetDefinitionSchema),
}).superRefine(({ config, definitions }, ctx) => {
  function issue(path: (string | number)[], message: string) {
    ctx.addIssue({ code: 'custom', path, message })
  }

  const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]))
  if (definitionsById.size !== definitions.length) issue(['definitions'], 'Definition IDs must be unique.')
  const pageIds = new Set(config.pages.map((page) => page.id))
  if (pageIds.size !== config.pages.length) issue(['config', 'pages'], 'Page IDs must be unique.')
  if (!pageIds.has(config.homePageId)) issue(['config', 'homePageId'], 'Home must reference a page in this display.')
  if (config.pageOrder.length !== pageIds.size || new Set(config.pageOrder).size !== pageIds.size
    || config.pageOrder.some((id) => !pageIds.has(id))) {
    issue(['config', 'pageOrder'], 'Page order must contain every page exactly once.')
  }
  if (!config.profiles[config.defaultOrientation]) {
    issue(['config', 'defaultOrientation'], 'The default orientation must have a grid profile.')
  }

  const instanceIds = new Set<string>()
  config.pages.forEach((page, pageIndex) => {
    const pagePath = ['config', 'pages', pageIndex]
    const widgets = new Map(page.widgets.map((widget) => [widget.id, widget]))
    page.widgets.forEach((widget, widgetIndex) => {
      const widgetPath = [...pagePath, 'widgets', widgetIndex]
      if (instanceIds.has(widget.id)) issue([...widgetPath, 'id'], 'Widget instance IDs must be unique.')
      instanceIds.add(widget.id)
      if (!definitionsById.has(widget.definitionId)) {
        issue([...widgetPath, 'definitionId'], 'Widget definition is missing.')
      }
    })

    for (const orientation of orientationSchema.options) {
      const layout = page.layouts[orientation]
      const profile = config.profiles[orientation]
      const layoutPath = [...pagePath, 'layouts', orientation]
      if (!layout) {
        if (orientation === config.defaultOrientation) issue(layoutPath, 'The default orientation must have a layout.')
        continue
      }
      if (!profile) {
        issue(layoutPath, 'The layout must have a matching grid profile.')
        continue
      }

      const placedIds = new Set<string>()
      const inBounds: Placement[] = []
      layout.placements.forEach((placement, index) => {
        const path = [...layoutPath, 'placements', index]
        const widget = widgets.get(placement.instanceId)
        if (!widget) issue([...path, 'instanceId'], 'Placement must reference a widget on its page.')
        if (placedIds.has(placement.instanceId)) issue([...path, 'instanceId'], 'A widget can appear only once per layout.')
        placedIds.add(placement.instanceId)

        const definition = widget && definitionsById.get(widget.definitionId)
        if (definition && !definition.footprints.some(({ cols, rows }) => cols === placement.cols && rows === placement.rows)) {
          issue(path, 'Widget definition does not support this footprint.')
        }
        if (placement.col > profile.cols - placement.cols || placement.row > profile.rows - placement.rows) {
          issue(path, 'Placement is outside the grid.')
          return
        }
        if (inBounds.some((other) => overlaps(other, placement))) issue(path, 'Placement overlaps another widget.')
        inBounds.push(placement)
      })
      if (page.widgets.some((widget) => !placedIds.has(widget.id))) {
        issue([...layoutPath, 'placements'], 'Every widget must have a placement in this published layout.')
      }
    }
  })
})

export type PublishedDisplay = z.infer<typeof publishedDisplaySchema>
