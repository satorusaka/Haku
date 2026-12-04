// Icons picked per option (HAK-151): one icon picker per option the bound device reports. An option without a pick
// shows the icon drawn for it by default: the device's (ADR-036), then the layout's, or none. Clearing a pick goes back
// to that default.
import type { V2SettingDeclaration, V2SettingValue, V2WidgetPackage } from "@haku/contracts"
import { cn } from "@/lib/utils"
import { fieldLabel, IconPicker, reportedAt, type SettingContext } from "./setting-field"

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
  const fromDevice = deviceIcons(report, field)
  // Saving keeps only the options the device reports now, so picks for options it dropped don't pile up.
  const save = (option: string, icon: string | null) => {
    const kept = Object.entries(picked).filter(([key]) => key !== option && reported?.includes(key))
    onChange(Object.fromEntries(icon ? [...kept, [option, icon]] : kept))
  }

  return <div role="group" aria-labelledby={labelId} className="grid grid-cols-1 gap-1.5">
    <span id={labelId} className={cn(fieldLabel, "wrap-anywhere")}>{declaration.label}</span>
    {reported === null && <p className="text-xs text-haku-secondary">{bound ? "Waiting for the device's options" : "Choose a resource first"}</p>}
    {reported && <ul className="grid grid-cols-1 gap-1">
      {reported.map((option, index) => {
        const optionId = `${labelId}-option-${index}`
        const current = Object.hasOwn(picked, option) ? picked[option]! : null
        return <li key={option} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-2">
          <span id={optionId} className="truncate" title={option}>{option}</span>
          <IconPicker labelId={`${labelId} ${optionId}`} value={current} fallback={fromDevice.get(option) ?? builtIn[option]}
            onChange={icon => { if (icon !== current) save(option, icon) }}
            onClear={() => save(option, null)} clearLabel={`Use the default icon for ${option}`} />
        </li>
      })}
    </ul>}
  </div>
}

/**
 * The icons a report gives the options in a list, from the icons list beside it in the same order: control.mode.v1's
 * icons beside modes (ADR-036).
 */
function deviceIcons(report: unknown, field: string) {
  const path = field.split(".")
  const icons = reportedAt(report, [...path.slice(0, -1), "icons"].join("."))
  const options = reportedAt(report, field)
  const found = new Map<string, string>()
  if (Array.isArray(options) && Array.isArray(icons)) {
    options.forEach((option, index) => {
      const icon = icons[index]
      if (typeof option === "string" && typeof icon === "string") found.set(option, icon)
    })
  }
  return found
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
