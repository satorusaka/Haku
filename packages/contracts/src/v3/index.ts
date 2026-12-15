import { v2StandardCapabilities } from '../v2-capabilities.ts'
import type { V3Diagnostic, V3Manifest, V3Registry } from './types.ts'
import { byteLimit, bytes, developmentEnvelope, duplicateKey, error, guardData, manifestSchema, pointerPart } from './wire.ts'
import { checkBindings } from './semantics.ts'
import { checkDrawer } from './drawer.ts'
import { historyCapabilities } from './history.ts'
import { calendarRangeCapability, calendarRangeContract } from './calendar-range.ts'

export type * from './types.ts'
export type * from './scene-types.ts'
export type * from './chart-types.ts'
export { chartDevelopmentEnvelope } from './chart-wire.ts'
export { chartsIn, measureChartCost } from './chart-semantics.ts'
export { guidelineHints, namedInsets, typeRamp } from './guideline.ts'
export { fontRoundness, fontWeight, fontWidth, v3FontFamilies, v3FontRoundness, v3FontWeights, v3FontWidths } from './fonts.ts'
export { measureSceneCost, sceneWithinBudget, scenesIn, type SceneCost } from './scene-semantics.ts'
export * from './history.ts'
export { clockField, isoWeek, v3ClockFields, type V3ClockField, type V3ClockFieldName, type V3ClockFieldType } from './clock.ts'
export * from './calendar.ts'
export * from './calendar-range.ts'
export { evaluateSceneNumber, sceneBlurLimit, sceneCoordinateLimit, sceneDevelopmentEnvelope, sceneSystemPaints } from './scene-expression.ts'
// Extend the isolated registry only. Old providers can omit location entirely.
export const standardRegistry = structuredClone(v2StandardCapabilities)
const events = standardRegistry['calendar.events.v1']!.report.properties.events
if (events?.type === 'array' && events.items.type === 'object') {
  events.items.properties.location = { type: 'string', maxLength: 64, nullable: true }
}
Object.assign(standardRegistry, historyCapabilities, { [calendarRangeCapability]: calendarRangeContract })
export { developmentEnvelope }
export { v3DrawerBudgets } from './wire.ts'
export { drawerControls, drawerRowControl, drawerTogglesShown, drawerTrackLimit } from './drawer.ts'
export { canonicalJson } from './wire.ts'
export { validateSettings, validateListFields } from './semantics.ts'

export function validateManifest(raw: unknown, registry: V3Registry = standardRegistry): V3Diagnostic[] {
  if (raw && typeof raw === 'object' && 'formatVersion' in raw && raw.formatVersion !== 3) {
    return [error('WIDGET_FORMAT_UNSUPPORTED','/formatVersion','3',typeof raw.formatVersion === 'number' ? String(raw.formatVersion) : typeof raw.formatVersion,'Rebuild using @haku/sdk/v3.')]
  }
  const invalid = guardData(raw)
  if (invalid) return [invalid]
  if (bytes(JSON.stringify(raw)) > developmentEnvelope.bytes) return [byteLimit()]
  const result = manifestSchema.safeParse(raw)
  const issues = result.success ? [...checkBindings(result.data,registry),...checkDrawer(result.data,registry,checkBindings)] : result.error.issues.map(problem => {
    const path = problem.path.map(key => '/' + pointerPart(key)).join('')
    const index = problem.path[0] === 'layouts' ? problem.path[1] : undefined
    const footprint = typeof index === 'number' ? (raw as V3Manifest)?.layouts?.[index]?.footprint : undefined
    const key = problem.code === 'unrecognized_keys' ? problem.keys[0] : undefined
    const unsupported = problem.path.at(-1) === 'type' || key === 'slots'
    const diag = key !== undefined
      ? error(unsupported ? 'UNSUPPORTED_FEATURE' : 'UNKNOWN_FIELD',path+'/'+pointerPart(key),'declared property',key,'Remove unsupported properties.')
      : error(unsupported ? 'UNSUPPORTED_FEATURE' : 'INVALID_SHAPE',path,'supported v3 data',problem.code,
          unsupported ? 'Use a supported UI node.' : problem.message)
    if (typeof footprint === 'string') diag.footprint = footprint
    return diag
  })
  return issues.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.code.localeCompare(b.code))
}

export function parseManifest(json: string, registry: V3Registry = standardRegistry):
  {manifest?: V3Manifest; diagnostics: V3Diagnostic[]} {
  if (bytes(json) > developmentEnvelope.bytes) return {diagnostics:[byteLimit()]}
  let raw: unknown
  try { raw = JSON.parse(json) }
  catch { return {diagnostics:[error('INVALID_JSON','','valid JSON','syntax error','Correct the JSON syntax.')]} }
  const duplicate = duplicateKey(json)
  if (duplicate) return {diagnostics:[duplicate]}
  const diagnostics = validateManifest(raw,registry)
  return diagnostics.length ? {diagnostics} : {manifest:raw as V3Manifest,diagnostics}
}
export { stepDomain } from './stepper.ts'
export { layoutActions, placedGrants } from './grants.ts'
export { v3GridScale, v3TileGeometry, type V3TileGeometry } from './targets.ts'
export { conditionMatches, rangeLimits, readBinding } from './bindings.ts'
