// A search box whose matches come from the extension (doc 12, HAK-842), for a setting or for a field of its form.
import { useEffect, useState } from "react"
import { RequestError } from "@haku/browser"
import { useQuery } from "@tanstack/react-query"
import { Search01Icon } from "@hugeicons/core-free-icons"
import type { V1IntegrationSettingOption, V1SettingChoice } from "@haku/contracts"
import { studioApi, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList,
  ComboboxPopup, ComboboxStatus,
} from "@/components/ui/combobox"
import type { ConnectionSetting } from "./connection-settings"
import { integrationKeys } from "./data"

/** Search results the extension sent, by their group headings in the order they came. */
type OptionGroup = { value: string; items: V1IntegrationSettingOption[] }
function optionGroups(options: V1IntegrationSettingOption[]): OptionGroup[] {
  const groups: OptionGroup[] = []
  for (const option of options) {
    const name = option.group ?? ""
    const last = groups.at(-1)
    if (last && last.value === name) last.items.push(option)
    else groups.push({ value: name, items: [option] })
  }
  return groups
}

function useDebounced<T>(value: T, ms: number) {
  const [current, setCurrent] = useState(value)
  useEffect(() => { const timer = setTimeout(() => setCurrent(value), ms); return () => clearTimeout(timer) }, [value, ms])
  return current
}

/** Just connected or saved, the integration takes a moment before it can search. */
export const waits = {
  retry: (count: number, error: Error) => error instanceof RequestError && error.problem.code === "INTEGRATION_NOT_CONNECTED" && count < 5,
  retryDelay: 1000,
}

/** A search box whose matches come from the extension. */
export function SettingSearch({ integration, setting, search, at, label, placeholder, disabled = false, hidden, codes, picked, invalid, name, onPick }: {
  integration: Integration
  setting: ConnectionSetting
  /** The unsaved plain settings. */
  search: Record<string, string>
  /** For a field of a form: its key, and its form's when there are several. */
  at?: { form?: string; field: string }
  label: string
  placeholder: string
  disabled?: boolean
  /** Values to leave out, such as those already in the list. */
  hidden?: ReadonlySet<string>
  codes: boolean
  /** What the box shows while nobody types, for a pick of one. */
  picked?: string
  invalid?: boolean
  name?: string
  onPick: (option: V1IntegrationSettingOption) => void
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const typed = useDebounced(query.trim(), 200)
  const searchKey = JSON.stringify(search)
  const options = useQuery({
    queryKey: [...integrationKeys.detail(integration.id), "setting-options", setting.key, at?.form, at?.field, typed, searchKey],
    queryFn: ({ signal }) => studioApi.searchIntegrationSettingOptions(integration.id, setting.key, { query: typed, ...at }, search, signal),
    enabled: open && !disabled,
    staleTime: 30_000,
    placeholderData: previous => previous,
    ...waits,
  })
  const groups = optionGroups((options.data?.options ?? []).filter(option => !hidden?.has(option.value)))
  return <Combobox<V1IntegrationSettingOption | null> items={groups} filter={null} value={null} open={open && !disabled}
    onOpenChange={next => { setOpen(next); if (!next && picked !== undefined) setQuery("") }}
    inputValue={query || (open ? "" : picked ?? "")} onInputValueChange={(next, details) => { if (details.reason !== "item-press") setQuery(next) }}
    itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, other) => item?.value === other?.value}
    onValueChange={item => { if (item) { onPick(item); setQuery("") } }}>
    <ComboboxInput aria-label={label} placeholder={placeholder} disabled={disabled} showTrigger={false} aria-invalid={invalid || undefined} name={name}
      {...at ? {} : { startAddon: <StudioIcon icon={Search01Icon} />, size: "lg" }} />
    <ComboboxPopup className="w-(--anchor-width) min-w-[min(20rem,var(--available-width))]">
      {options.isError ? <ComboboxStatus>{searchProblem(options.error)}</ComboboxStatus>
        : <ComboboxEmpty>{options.isFetching ? "Searching…" : "No matches"}</ComboboxEmpty>}
      <ComboboxList>
        {(group: OptionGroup) => <ComboboxGroup key={group.value || "results"} items={group.items}>
          {group.value && <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel>}
          <ComboboxCollection>
            {(option: V1IntegrationSettingOption) => <ComboboxItem key={option.value} value={option} className="grid-cols-1 py-2 *:col-start-1">
              <OptionLine option={option} code={option.code ?? (codes ? option.value : undefined)} />
            </ComboboxItem>}
          </ComboboxCollection>
        </ComboboxGroup>}
      </ComboboxList>
    </ComboboxPopup>
  </Combobox>
}

/** The extension's own words for a search that failed, where it gave some. */
export const searchProblem = (error: unknown) =>
  (error instanceof RequestError && error.problem.code === "SETTING_SEARCH_FAILED" && error.problem.testMessage) || problemMessage(error)

export const chosen = ({ value, label, detail, code }: V1IntegrationSettingOption): V1SettingChoice => ({ value, label, ...detail ? { detail } : {}, ...code ? { code } : {} })

/** A match: its code, label and detail, and a short note at the end. */
export function OptionLine({ option, code }: { option: V1IntegrationSettingOption; code: string | undefined }) {
  return <span className="flex w-full min-w-0 items-center gap-3">
    {code && <span className="max-w-28 min-w-14 shrink-0 truncate font-mono text-xs text-haku-secondary">{code}</span>}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{option.label}</span>
      {option.detail && <span className="block truncate text-xs text-haku-secondary">{option.detail}</span>}
    </span>
    {option.meta && <span className="shrink-0 text-xs text-haku-secondary">{option.meta}</span>}
  </span>
}
