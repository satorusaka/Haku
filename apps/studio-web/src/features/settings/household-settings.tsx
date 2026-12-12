import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Clock01Icon, Globe02Icon, Location01Icon, RulerIcon, TranslateIcon } from "@hugeicons/core-free-icons"
import type { V1Household, V1HouseholdFormats } from "@haku/contracts"
import { householdFormats } from "@haku/renderer-react"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, studioHourCycle, useHousehold } from "@/api/queries"
import { PageHeader } from "@/components/haku/page-header"
import { SettingsRow, SettingsSection, SettingsSubRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { HouseholdDialog } from "@/features/displays/household-dialog"
import { LiveShell } from "@/features/live-shell"

// Settings (ADR-040): the Owner's household-wide settings, which every display and Studio preview follows. Each change saves
// as it's made and reaches displays over their settings stream, without publishing.

/** Languages offered for Region, each named in its own language by the browser. A saved one not listed is kept. */
const regions = [
  "en-SG", "en-GB", "en-US", "en-AU", "en-CA", "en-IE", "en-IN", "en-NZ", "en-ZA", "zh-SG", "zh-CN", "zh-HK", "zh-TW", "ms-MY", "ta-SG",
  "id-ID", "th-TH", "vi-VN", "ja-JP", "ko-KR", "fr-FR", "fr-CA", "de-DE", "de-CH", "es-ES", "es-MX", "it-IT", "nl-NL", "pt-PT", "pt-BR",
  "sv-SE", "nb-NO", "da-DK", "fi-FI", "pl-PL", "tr-TR", "ar-AE", "he-IL", "hi-IN",
]
const automatic = "auto"
// On a phone a row's control wraps under its label, lined up with the label.
const row = "max-sm:flex-wrap max-sm:[&>div:nth-child(2)]:basis-0 max-sm:[&>div:nth-child(2)]:grow max-sm:[&>div:last-child]:basis-full max-sm:[&>div:last-child]:ps-[30px]"
const hourCycles: Record<V1HouseholdFormats["hourCycle"], string> = { auto: "Automatic", h23: "24-hour", h12: "12-hour" }
const unitChoices: Record<V1HouseholdFormats["units"], string> = { auto: "Automatic", metric: "Metric", imperial: "Imperial" }

function regionName(tag: string) {
  try {
    const name = new Intl.DisplayNames([tag], { type: "language" }).of(tag)
    return name ? `${name.charAt(0).toLocaleUpperCase(tag)}${name.slice(1)}` : tag
  } catch { return tag }
}

const browserRegion = () => {
  try { return Intl.getCanonicalLocales(navigator.language)[0] ?? null } catch { return null }
}

export default function HouseholdSettings() {
  const household = useHousehold()
  const [locationOpen, setLocationOpen] = useState(false)
  return <LiveShell title="Settings" section="settings">
    <PageHeader title="Settings" description="For the whole household: every display and Studio preview follows these." />
    <div className="grid max-w-2xl gap-6 px-4 pb-8 text-sm sm:px-6 lg:px-10">
      {household.isPending ? <p role="status" className="flex items-center gap-2 text-haku-secondary"><Spinner />Loading settings…</p>
        : household.isError ? <Alert variant="error">{problemMessage(household.error)}</Alert>
        : <SettingsForm household={household.data} onLocation={() => setLocationOpen(true)} />}
    </div>
    <HouseholdDialog household={household.data} open={locationOpen} onOpenChange={setLocationOpen} />
  </LiveShell>
}

function SettingsForm({ household, onLocation }: { household: V1Household; onLocation: () => void }) {
  const client = useQueryClient()
  const saved = (next: V1Household) => {
    client.setQueryData(keys.household, next)
    // Display schedules follow the household's time zone.
    void client.invalidateQueries({ predicate: query => query.queryKey[0] === "displays" && query.queryKey[2] === "settings" })
  }
  const zone = useMutation({ mutationFn: studioApi.setHouseholdTimeZone, onSuccess: saved })
  const formats = useMutation({ mutationFn: studioApi.setHouseholdFormats, onSuccess: saved })
  const error = zone.error ?? formats.error
  const current = household.formats
  const change = (next: Partial<V1HouseholdFormats>) => formats.mutate({ ...current, ...next })
  const suggested = current.locale === null ? browserRegion() : null

  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
    return all.includes(household.timeZone) ? all : [household.timeZone, ...all]
  }, [household.timeZone])
  const zoneItems = [
    ...(household.location ? [] : [{ value: automatic, label: `Server’s time zone${household.timeZoneSet ? "" : ` (${household.timeZone.replaceAll("_", " ")})`}` }]),
    ...zones.map(item => ({ value: item, label: item.replaceAll("_", " ") })),
  ]
  const regionItems = [
    { value: automatic, label: "Each display’s browser" },
    ...(current.locale && !regions.includes(current.locale) ? [current.locale] : []).concat(regions).map(tag => ({ value: tag, label: regionName(tag) })),
  ]

  return <div className="grid gap-6">
    <p role="status" aria-live="polite" className="sr-only">{zone.isPending || formats.isPending ? "Saving…" : zone.isSuccess || formats.isSuccess ? "Saved." : ""}</p>
    {error && <Alert variant="error">{problemMessage(error)}</Alert>}

    <SettingsSection title="Location & time">
      <SettingsRow className={row} icon={Location01Icon} label="Location" note={household.location ? "Displays set to Automatic turn light at sunrise and dark at sunset here." : "Set one so Automatic appearance follows sunrise and sunset."}>
        <span className="me-3 text-haku-secondary">{household.location?.label ?? "Not set"}</span>
        <Button variant="outline" size="sm" onClick={onLocation}>{household.location ? "Change…" : "Set location…"}</Button>
      </SettingsRow>
      <SettingsRow className={row} icon={Globe02Icon} label="Time zone" note="Clocks, calendars and forecasts on every display use this zone.">
        <Pick label="Time zone" value={household.timeZoneSet ? household.timeZone : automatic} items={zoneItems}
          onChange={value => zone.mutate(value === automatic ? null : value)} />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Formats" caption={preview(household)}>
      <SettingsRow className={row} icon={TranslateIcon} label="Region" note="Day and month names, date order and number separators.">
        <Pick label="Region" value={current.locale ?? automatic} items={regionItems}
          onChange={value => change({ locale: value === automatic ? null : value })} />
      </SettingsRow>
      {suggested && <SettingsSubRow label={`This browser uses ${regionName(suggested)}.`} className="min-h-0 pt-0 pb-2.5">
        <Button variant="link" size="sm" className="h-auto p-0 text-xs font-normal" onClick={() => change({ locale: suggested })}>Use it for the household</Button>
      </SettingsSubRow>}
      <SettingsRow className={row} icon={Clock01Icon} label="Time format" note="Automatic follows the region. A Clock can still choose its own.">
        <Choice label="Time format" value={current.hourCycle} options={hourCycles} onChange={hourCycle => change({ hourCycle })} />
      </SettingsRow>
      <SettingsRow className={row} icon={RulerIcon} label="Units" note="Temperatures in °C or °F. Automatic shows each source’s own units.">
        <Choice label="Units" value={current.units} options={unitChoices} onChange={units => change({ units })} />
      </SettingsRow>
    </SettingsSection>
  </div>
}

/** "Sat 12 Dec · 16:31 · 24°C", as a display would write it now. */
function preview(household: V1Household) {
  const formats = householdFormats(household)
  const cycle = studioHourCycle(formats)
  const now = new Date()
  const zone = { timeZone: household.timeZone }
  const locale = formats.locale
  const date = new Intl.DateTimeFormat(locale, { ...zone, weekday: "short", day: "numeric", month: "short" }).format(now)
  const time = new Intl.DateTimeFormat(locale, { ...zone, hour: cycle === "h12" ? "numeric" : "2-digit", minute: "2-digit", hourCycle: cycle }).format(now)
  const temperature = household.formats.units === "imperial" ? "75°F" : household.formats.units === "metric" ? "24°C" : null
  return [date, time, temperature].filter(Boolean).join(" · ")
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string>; onChange: (value: T) => void
}) {
  return <RadioGroup aria-label={label} value={value} onValueChange={next => { if (next !== value) onChange(next as T) }}
    render={<SegmentedControl />}>
    {(Object.entries(options) as [T, string][]).map(([key, text]) =>
      <Radio.Root key={key} value={key} nativeButton render={<SegmentedControlItem />}>{text}</Radio.Root>)}
  </RadioGroup>
}

function Pick({ label, value, items, onChange }: {
  label: string; value: string; items: { value: string; label: string }[]; onChange: (value: string) => void
}) {
  return <Select items={items} value={value} onValueChange={next => { if (next !== null && next !== value) onChange(next) }}>
    <SelectTrigger aria-label={label} size="sm" className="w-56"><SelectValue /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false}>{items.map(item =>
      <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
  </Select>
}
