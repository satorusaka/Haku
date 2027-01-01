import { v2StandardCapabilities } from '../v2-capabilities.ts'
import { hakuCapabilities } from '../v2-haku-capabilities.ts'
import type { ComplicationManifest, WidgetDiagnostic, WidgetManifest, WidgetPackage, WidgetRegistry } from './types.ts'
import { byteLimit, bytes, complicationSchema, developmentEnvelope, duplicateKey, error, guardData, manifestSchema, pointerPart } from './wire.ts'
import type { PhotoSelection } from '../photos.ts'
import { checkComplication } from './complication.ts'
import { checkBindings } from './semantics.ts'
import { checkDrawer } from './drawer.ts'
import { checkPreview } from './preview.ts'
import { checkPresets } from './presets.ts'
import { historyCapabilities } from './history.ts'
import { calendarRangeCapability, calendarRangeContract } from './calendar-range.ts'

export type * from './types.ts'
export { widgetAspectRatio } from './aspect.ts'
export type * from './scene-types.ts'
export type * from './chart-types.ts'
export { chartDevelopmentEnvelope } from './chart-wire.ts'
export { chartsIn, isChartStat, measureChartCost } from './chart-semantics.ts'
export { chartWithSettings, isChartSetting } from './chart-settings.ts'
export { guidelineHints, namedInsets, typeRamp } from './guideline.ts'
export { fontRoundness, fontWeight, fontWidth, widgetFontFamilies, widgetFontRoundness, widgetFontWeights, widgetFontWidths } from './fonts.ts'
export { measureSceneCost, sceneWithinBudget, scenesIn, tileClip, type SceneCost } from './scene-semantics.ts'
export * from './history.ts'
export * from './forecast.ts'
export * from './events.ts'
export { sunAt, sunField, widgetSunFields, type WidgetHostSun, type WidgetSunDay, type WidgetSunField, type WidgetSunFieldName } from './sun.ts'
export { clockField, isoWeek, widgetClockFields, widgetClockWeekDay, type WidgetClockField, type WidgetClockFieldName, type WidgetClockFieldType } from './clock.ts'
export * from './calendar.ts'
export * from './timeline.ts'
export * from './calendar-range.ts'
export * from './list-input.ts'
export * from './report-settings.ts'
export { angularSlices, evaluateSceneNumber, sceneBlurLimit, sceneCoordinateLimit, sceneDevelopmentEnvelope, sceneDotLimits, sceneSystemPaints } from './scene-expression.ts'
export { readSceneDots, type SceneDotPattern, type SceneDotRun } from './scene-dots.ts'
// Extend the isolated registry only. Old providers can omit location entirely.
export const standardRegistry = structuredClone(v2StandardCapabilities)
const events = standardRegistry['calendar.events.v1']!.report.properties.events
if (events?.type === 'array' && events.items.type === 'object') {
  events.items.properties.location = { type: 'string', maxLength: 64, nullable: true }
}
Object.assign(standardRegistry, historyCapabilities, { [calendarRangeCapability]: calendarRangeContract })
/** What a connection to a provider may serve: every standard capability but Haku's reports about itself (HAK-607). */
export const providerRegistry = Object.fromEntries(Object.entries(standardRegistry).filter(([name]) => !hakuCapabilities.has(name))) as typeof standardRegistry
export { developmentEnvelope }
export { widgetChoiceBudgets, widgetDrawerBudgets, widgetPresetBudgets, widgetPresetKeyPattern, widgetReportSettings, widgetTextSetting } from './wire.ts'
export { checkPresets, findPreset, presetManifest, presetSuggestion, suggestionMatches, type WidgetSuggestionCandidate } from './presets.ts'
export { drawerControls, drawerRowControl, drawerTogglesShown, drawerTrackLimit } from './drawer.ts'
export { canonicalJson } from './wire.ts'
export { validateSettings, validateListFields } from './semantics.ts'
export { checkPreview, checkPreviewSample, checkSampleReport, generatedReport, previewData, previewDefaults, previewHints, previewInstant, type WidgetPreviewData } from './preview.ts'
export {
  previewComplication, resolveComplication, worstCaseComplication,
  type ComplicationFormat, type ComplicationSource, type ResolvedComplication,
} from './complication-content.ts'
export { complicationClockFields, complicationLimits, sunFields } from './complication.ts'
export { formatDuration } from './duration.ts'

/** True for a widget package; complications have no layouts and can't be placed on a page by themselves. */
export const isWidget = (manifest: WidgetPackage): manifest is WidgetManifest => manifest.kind === 'widget'
export const isComplication = (manifest: WidgetPackage): manifest is ComplicationManifest => manifest.kind === 'complication'

/** What a placed widget's photos setting shows (HAK-548), or null while nothing is chosen or without such a setting. */
export function chosenPhotos(manifest: Pick<WidgetManifest, 'settings'>, settings: Record<string, unknown> | undefined): PhotoSelection | null {
  const key = Object.keys(manifest.settings).find(name => manifest.settings[name]!.kind === 'photos')
  return key ? settings?.[key] as PhotoSelection | null | undefined ?? null : null
}

/** Validate a widget or complication package. Every diagnostic carries a shared code for the CLI, Studio and server. */
export function validateManifest(raw: unknown, registry: WidgetRegistry = standardRegistry): WidgetDiagnostic[] {
  if (raw && typeof raw === 'object' && 'formatVersion' in raw && raw.formatVersion !== 1) {
    return [error('WIDGET_FORMAT_UNSUPPORTED','/formatVersion','1',typeof raw.formatVersion === 'number' ? String(raw.formatVersion) : typeof raw.formatVersion,'Rebuild using haku-sdk/widgets.')]
  }
  const invalid = guardData(raw)
  if (invalid) return [invalid]
  if (bytes(JSON.stringify(raw)) > developmentEnvelope.bytes) return [byteLimit()]
  // Doc 29: every package says what it is. Nothing is guessed from its shape.
  const kind = raw && typeof raw === 'object' && 'kind' in raw ? raw.kind : undefined
  if (kind !== 'widget' && kind !== 'complication') {
    return [error('PACKAGE_KIND','/kind','widget or complication',kind === undefined ? 'missing' : String(kind),
      "Declare kind: 'widget' or 'complication'. Rebuild with haku-sdk/widgets.")]
  }
  const result = kind === 'widget' ? manifestSchema.safeParse(raw) : complicationSchema.safeParse(raw)
  const issues = result.success
    ? (isWidget(result.data) ? [...checkBindings(result.data,registry),...checkDrawer(result.data,registry,checkBindings),...checkPreview(result.data,registry),...checkPresets(result.data,registry)] : checkComplication(result.data,registry))
    : result.error.issues.map(problem => {
    const path = problem.path.map(key => '/' + pointerPart(key)).join('')
    const index = problem.path[0] === 'layouts' ? problem.path[1] : undefined
    const footprint = typeof index === 'number' ? (raw as WidgetManifest)?.layouts?.[index]?.footprint : undefined
    const key = problem.code === 'unrecognized_keys' ? problem.keys[0] : undefined
    const unsupported = problem.path.at(-1) === 'type' || key === 'slots'
    const diag = key !== undefined
      ? error(unsupported ? 'UNSUPPORTED_FEATURE' : 'UNKNOWN_FIELD',path+'/'+pointerPart(key),'declared property',key,'Remove unsupported properties.')
      : error(unsupported ? 'UNSUPPORTED_FEATURE' : 'INVALID_SHAPE',path,'supported data',problem.code,
          unsupported ? 'Use a supported UI node.' : problem.message)
    if (typeof footprint === 'string') diag.footprint = footprint
    return diag
  })
  return issues.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.code.localeCompare(b.code))
}

export function parseManifest(json: string, registry: WidgetRegistry = standardRegistry):
  {manifest?: WidgetPackage; diagnostics: WidgetDiagnostic[]} {
  if (bytes(json) > developmentEnvelope.bytes) return {diagnostics:[byteLimit()]}
  let raw: unknown
  try { raw = JSON.parse(json) }
  catch { return {diagnostics:[error('INVALID_JSON','','valid JSON','syntax error','Correct the JSON syntax.')]} }
  const duplicate = duplicateKey(json)
  if (duplicate) return {diagnostics:[duplicate]}
  const diagnostics = validateManifest(raw,registry)
  return diagnostics.length ? {diagnostics} : {manifest:raw as WidgetPackage,diagnostics}
}
export { stepDomain } from './stepper.ts'
export { layoutActions, placedGrants } from './grants.ts'
export { widgetFootprint, widgetFootprintCorners, widgetFootprintCovers, widgetFootprintEntries, widgetFootprintKey, widgetFootprintLabel, widgetFootprintPattern, widgetFootprintSizes, widgetFootprintSpan, widgetFootprintSpans, widgetFootprintWithin, widgetFootprintsOverlap, isFootprintGroup, type WidgetFootprintSpan } from './footprints.ts'
export { widgetDefaultPage, widgetGridScale, widgetLayoutFor, widgetPagePresets, widgetPageShapes, widgetPageSize, widgetPageSizeFloors, widgetPageSizes, widgetPageGeometry, widgetTileGeometry, type WidgetPageSize, type WidgetTileGeometry } from './targets.ts'
export { amongIndex, conditionMatches, pinRank, rangeLimits, readBinding } from './bindings.ts'
