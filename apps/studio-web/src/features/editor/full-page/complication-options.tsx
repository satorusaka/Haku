// What can be changed about a complication once it is in its place: its name and icon, and what it reads when that is the
// household's or several. Another device is another reading, so the picker changes that.
import { v1BoundResourceIds, v1FollowsHousehold, v1HouseholdBinding, v1HouseholdBindingFor, v1HouseholdFollows, type V1Binding } from "@haku/contracts"
import { listInputLimit, type ComplicationManifest } from "@haku/contracts/widgets"
import { useId } from "react"
import { useHouseholdDefaults } from "@/api/queries"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { capabilityLabel } from "@/features/integrations/capability-label"
import type { ComplicationEntry, PlacedComplication } from "../catalog"
import { ResourceList } from "../resource-list"
import { fieldLabel, SettingField } from "../settings/setting-field"
import { fieldDeclaration, fieldValue, settingValue } from "../settings/widget-setting"
import { ResourcePicker, resourcesLabel, type BindableLight } from "../widget-inspector"
import { complicationName, mainInput } from "./readings"

/** The inputs a person chooses here: every one but the device a reading is of. */
const chosenInputs = (manifest: ComplicationManifest) => {
  const main = mainInput(manifest)
  return Object.entries(manifest.inputs).filter(([key, input]) => key !== main?.[0] || input.multiple || v1HouseholdFollows(input.capability))
}
export const hasOptions = (manifest: ComplicationManifest) => Object.keys(manifest.settings).length > 0 || chosenInputs(manifest).length > 0

export function ComplicationOptions({ item, entry, resources, onChange }: {
  item: PlacedComplication; entry: ComplicationEntry; resources: readonly BindableLight[]; onChange: (item: PlacedComplication) => void
}) {
  const { manifest } = entry
  return <div className="grid grid-cols-1 gap-4 wrap-anywhere">
    <h4 className="text-sm font-medium">{complicationName(item, entry.title)}</h4>
    {Object.entries(manifest.settings).map(([key, setting]) => <SettingField key={key} name={key} declaration={fieldDeclaration(setting)}
      value={fieldValue(setting, item.settings[key])} context={{ boundValues: null }}
      onChange={next => onChange({ ...item, settings: { ...item.settings, [key]: settingValue(setting, next) } })} />)}
    {chosenInputs(manifest).map(([key, input]) => <Source key={key} input={input} binding={item.bindings[key] ?? null} resources={resources}
      onChange={binding => onChange({ ...item, bindings: { ...item.bindings, [key]: binding } })} />)}
  </div>
}

function Source({ input, binding, resources, onChange }: {
  input: ComplicationManifest["inputs"][string]; binding: V1Binding; resources: readonly BindableLight[]; onChange: (binding: V1Binding) => void
}) {
  const labelId = useId()
  const household = useHouseholdDefaults().data?.resolved
  const { capability, multiple } = input
  const items = resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")
  const follows = v1FollowsHousehold(binding)
  const label = capabilityLabel(capability) ?? "resource"
  const bound = follows ? [] : v1BoundResourceIds(binding)
  // Not a Field, whose label would name each of the choices.
  return <div className="grid grid-cols-1 gap-1.5">
    <span id={labelId} className={fieldLabel}>{multiple ? resourcesLabel(capability) : label}</span>
    {v1HouseholdFollows(capability) && <ChoiceSegments aria-labelledby={labelId} size="sm" className="w-full *:flex-1" value={follows ? "household" : "choose"}
      options={[{ value: "household", label: "Household" }, { value: "choose", label: "Choose" }]}
      onChange={next => onChange(next === "household" ? v1HouseholdBinding : household ? v1HouseholdBindingFor(capability, Boolean(multiple), household) : null)} />}
    {!follows && (multiple
      ? <ResourceList labelId={labelId} items={items} bound={bound} list={false} max={listInputLimit(input)} entries={{}} placeholder={`Add a ${label}`}
        onChange={({ ids }) => onChange(ids.length ? ids : null)} />
      : <ResourcePicker labelId={labelId} items={items} bound={bound[0] ?? null} placeholder={input.optional ? "None" : `Choose a ${label}`} onChange={onChange} />)}
  </div>
}
