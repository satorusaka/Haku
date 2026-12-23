// Presets (HAK-491): ready-made uses of a widget that Studio lists as their own Add widget entries. A preset is never a
// widget of its own: it starts the same package with other setting defaults and ranks the resources that suit it first.
import type { WidgetDiagnostic, WidgetManifest, WidgetPreset, WidgetPresetSuggestion, WidgetPreviewSample, WidgetRegistry } from './types.ts'
import { validSetting } from './semantics.ts'
import { checkPreviewSample } from './preview.ts'
import { error, pointerPart } from './wire.ts'

function issue(code: string, path: string, expected: string, actual: string, hint: string): WidgetDiagnostic {
  return { ...error(code, path, expected, actual, hint), phase: 'semantic' }
}

/** Each preset's settings are declared settings with allowed values, its hints name a declared input, and its sample is valid. */
export function checkPresets(manifest: WidgetManifest, registry: WidgetRegistry): WidgetDiagnostic[] {
  const issues: WidgetDiagnostic[] = []
  manifest.presets?.forEach((preset, index) => {
    const base = '/presets/' + index
    for (const [key, value] of Object.entries(preset.settings ?? {})) {
      const declared = Object.hasOwn(manifest.settings, key) ? manifest.settings[key] : undefined
      if (!declared || !validSetting(declared, value)) issues.push(issue('PRESET_SETTING', base + '/settings/' + pointerPart(key),
        declared?.kind ?? 'declared setting', typeof value, 'Set only the widget’s declared settings, each to one of its allowed values.'))
    }
    const input = preset.suggest?.input
    if (input !== undefined && !Object.hasOwn(manifest.inputs, input))
      issues.push(issue('PRESET_INPUT', base + '/suggest/input', 'a declared input', input, 'Name the input the hints are for, or leave it out for every input.'))
    if (preset.preview) issues.push(...checkPreviewSample(manifest, preset.preview, base + '/preview', registry))
  })
  return issues
}

/** The preset with this key, if the package offers it. */
export function findPreset(manifest: Pick<WidgetManifest, 'presets'>, key: string | undefined): WidgetPreset | undefined {
  return key === undefined ? undefined : manifest.presets?.find(preset => preset.key === key)
}

/** A sample without the reports and settings a preset gives, so the preset's own show at every footprint. */
function without(sample: WidgetPreviewSample, reports: readonly string[], settings: readonly string[]): WidgetPreviewSample {
  const kept = <T,>(record: Record<string, T> | undefined, drop: readonly string[]) =>
    record && Object.fromEntries(Object.entries(record).filter(([key]) => !drop.includes(key)))
  const next: WidgetPreviewSample = {}
  const ownReports = kept(sample.reports, reports), ownSettings = kept(sample.settings, settings)
  if (ownReports && Object.keys(ownReports).length) next.reports = ownReports
  if (ownSettings && Object.keys(ownSettings).length) next.settings = ownSettings
  return next
}

/**
 * The package as a preset starts it: the preset's settings as the declared defaults, and its preview with the preset's
 * sample and settings over the widget's (at every footprint). Without presets of its own, so the result lists once.
 * Studio draws the preset's card and adds the widget from it; the placed widget still names the widget's own package.
 */
export function presetManifest(manifest: WidgetManifest, preset: WidgetPreset): WidgetManifest {
  const { presets: _presets, ...rest } = manifest
  const values = preset.settings ?? {}
  const settings = Object.fromEntries(Object.entries(manifest.settings).map(([key, setting]) =>
    [key, Object.hasOwn(values, key) ? { ...setting, default: values[key] } as typeof setting : setting]))
  const sampleSettings = { ...values, ...preset.preview?.settings }
  const sampleReports = preset.preview?.reports ?? {}
  const preview = manifest.preview ?? {}
  const shared = without(preview, Object.keys(sampleReports), Object.keys(sampleSettings))
  const footprints = preview.footprints && Object.fromEntries(Object.entries(preview.footprints).map(([key, sample]) =>
    [key, without(sample, Object.keys(sampleReports), Object.keys(sampleSettings))]))
  return {
    ...rest, settings,
    preview: {
      ...preview, ...shared,
      reports: { ...shared.reports, ...sampleReports },
      settings: { ...shared.settings, ...sampleSettings },
      ...(footprints ? { footprints } : {}),
    },
  }
}

/** The hints a preset gives for one input, if any. */
export function presetSuggestion(preset: WidgetPreset | undefined, input: string): WidgetPresetSuggestion | undefined {
  const suggest = preset?.suggest
  if (!suggest || (suggest.input !== undefined && suggest.input !== input)) return undefined
  return suggest.deviceClass?.length || suggest.unit?.length || suggest.words?.length ? suggest : undefined
}

/** What Studio knows of a resource to match it: its name, its device class and the unit of its current report. */
export type WidgetSuggestionCandidate = { label: string; deviceClass?: string | null; unit?: string | null }

/** Whether a resource meets any of the hints: a device class, a unit (exactly) or a whole word of its name (any case). */
export function suggestionMatches(suggest: WidgetPresetSuggestion, candidate: WidgetSuggestionCandidate) {
  if (candidate.deviceClass && suggest.deviceClass?.includes(candidate.deviceClass)) return true
  if (candidate.unit && suggest.unit?.includes(candidate.unit)) return true
  const words = candidate.label.toLowerCase().split(/[^\p{L}\p{N}]+/u)
  return Boolean(suggest.words?.some(word => {
    const parts = word.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    return parts.length > 0 && words.some((_, at) => parts.every((part, offset) => words[at + offset] === part))
  }))
}
