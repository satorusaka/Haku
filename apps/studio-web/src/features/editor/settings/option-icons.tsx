// Icons picked per option (HAK-151): one icon picker per option the bound device reports. An option without a pick
// shows the icon drawn for it by default: the device's (ADR-036), then the layout's, or none. Clearing a pick goes back
// to that default.
import type { V2SettingDeclaration, V2SettingValue, V2WidgetPackage } from "@haku/contracts"
import { optionLabel, reportedAt, reportedOptionNames, type SettingContext } from "./setting-field"
import { IconPicker } from "./icon-picker"
import { SettingSection } from "./setting-section"

type Declaration = Extract<V2SettingDeclaration, { kind: "optionIcons" }>

export function OptionIconsSetting({ name, declaration, value, onChange, context }: {
  name: string
  declaration: Declaration
  value: V2SettingValue
  onChange: (value: V2SettingValue) => void
  context: SettingContext
}) {
  const labelId = `editor-setting-${name}`
  const { input, field } = declaration.of.choices.from
  const report = context.boundValues?.[input]
  const reported = report === undefined ? null : [...new Set(strings(reportedAt(report, field)))]
  const bound = (context.boundInputs ?? Object.keys(context.boundValues ?? {})).includes(input)
  const picked = value && typeof value === "object" && !Array.isArray(value) ? value : {}
  const builtIn = context.builtInIcons?.[name] ?? {}
  const icons = reportedOptionNames(report, field, "icons")
  const labels = reportedOptionNames(report, field, "labels")
  // Saving keeps only the options the device reports now, so picks for options it dropped don't pile up.
  const save = (option: string, icon: string | null) => {
    const kept = Object.entries(picked).filter(([key]) => key !== option && reported?.includes(key))
    onChange(Object.fromEntries(icon ? [...kept, [option, icon]] : kept))
  }

  const set = reported ? reported.filter(option => Object.hasOwn(picked, option)).length : 0
  const summary = reported === null ? null : set > 0 ? `${set} of ${reported.length} set` : "Defaults"

  return <SettingSection id={`icons:${name}`} labelId={labelId} label={declaration.label} summary={summary} defaultOpen={false}>
    {reported === null && <p className="text-xs text-haku-secondary">{bound ? "Waiting for the device's options" : "Choose a resource first"}</p>}
    {reported && reported.length > 0 && <ul className="grid grid-cols-1 rounded-lg border border-haku-divider bg-haku-raised [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle">
      {reported.map((option, index) => {
        const optionId = `${labelId}-option-${index}`
        const current = Object.hasOwn(picked, option) ? picked[option]! : null
        const label = optionLabel(labels, option)
        return <li key={option} className="flex min-h-10 items-center gap-2 ps-3 pe-1">
          <span id={optionId} className="min-w-0 flex-1 truncate" title={label}>{label}</span>
          <IconPicker variant="compact" labelId={`${labelId} ${optionId}`} value={current} fallback={icons.get(option) ?? builtIn[option]}
            onChange={icon => { if (icon !== current) save(option, icon) }}
            onClear={() => save(option, null)} clearLabel={`Use the default icon for ${label}`} />
        </li>
      })}
    </ul>}
  </SettingSection>
}

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

/** Per optionIcons setting, the icons its segmented controls draw by default: what the picker shows before a pick. */
export function builtInIcons(manifest: Pick<V2WidgetPackage, "layouts">): Record<string, Record<string, string>> {
  const found: Record<string, Record<string, string>> = {}
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== "object") return
    const record = node as Record<string, unknown>
    if (record.type === "segmented" && typeof record.iconSetting === "string" && record.icons && typeof record.icons === "object") {
      found[record.iconSetting] = { ...found[record.iconSetting], ...(record.icons as Record<string, string>) }
    }
    for (const key of ["children", "template", "cell", "content"]) visit(record[key])
  }
  manifest.layouts.forEach(layout => visit(layout.root))
  return found
}
