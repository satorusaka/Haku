// The settings a widget passes to its extension for one input's report (HAK-723).
import type { WidgetInputDeclaration, WidgetSetting } from './types.ts'

/** The kinds of setting that may be passed: what they hold means something without the widget. */
export const reportSettingKinds = ['text', 'number', 'toggle', 'choice', 'list'] as const
export type WidgetReportSettings = Record<string, string | number | boolean | null | string[]>

/** What an input passes for a placed widget: the Owner's values, and the defaults of those they left alone. Undefined for an input that passes none. */
export function reportSettingsFor(input: Pick<WidgetInputDeclaration, 'settings'>, settings: Readonly<Record<string, unknown>>,
  declared: Readonly<Record<string, WidgetSetting>>): WidgetReportSettings | undefined {
  if (!input.settings) return undefined
  return Object.fromEntries(input.settings.map(key =>
    [key, (Object.hasOwn(settings, key) ? settings[key] : declared[key]?.default) ?? null])) as WidgetReportSettings
}
