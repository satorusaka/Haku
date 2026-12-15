import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Calendar03Icon, Clock01Icon, Globe02Icon, Location01Icon, RulerIcon, TranslateIcon } from "@hugeicons/core-free-icons"
import type { V1Household, V1HouseholdFormats } from "@haku/contracts"
import { householdFormats } from "@haku/renderer-react"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, studioHourCycle, useHousehold } from "@/api/queries"
import { PageHeader } from "@/components/haku/page-header"
import { SettingsChoiceRow, SettingsLinkRow, SettingsSelectRow, SettingsSection } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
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
const hourCycles: Record<V1HouseholdFormats["hourCycle"], string> = { auto: "Automatic", h23: "24-hour", h12: "12-hour" }
const unitChoices: Record<V1HouseholdFormats["units"], string> = { auto: "Automatic", metric: "Metric", imperial: "Imperial" }
// Four choices don't fit a phone's segmented control, so the week start is a menu.
const weekStarts: { value: V1HouseholdFormats["weekStart"]; label: string }[] = [
  { value: "auto", label: "Automatic" }, { value: "monday", label: "Monday" }, { value: "sunday", label: "Sunday" }, { value: "saturday", label: "Saturday" },
]

function regionName(tag: string) {
  try {
    const name = new Intl.DisplayNames([tag], { type: "language" }).of(tag)
    return name ? `${name.charAt(0).toLocaleUpperCase(tag)}${name.slice(1)}` : tag
  } catch { return tag }
}

export default function HouseholdSettings() {
  const household = useHousehold()
  const [locationOpen, setLocationOpen] = useState(false)
  return <LiveShell title="Settings" section="settings">
    <PageHeader title="Settings" />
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

  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
    return all.includes(household.timeZone) ? all : [household.timeZone, ...all]
  }, [household.timeZone])
  const zoneItems = [
    ...(household.location ? [] : [{ value: automatic, label: "Automatic" }]),
    ...zones.map(item => ({ value: item, label: item.replaceAll("_", " ") })),
  ]
  const regionItems = [
    { value: automatic, label: "Automatic" },
    ...(current.locale && !regions.includes(current.locale) ? [current.locale] : []).concat(regions).map(tag => ({ value: tag, label: regionName(tag) })),
  ]

  return <div className="grid gap-6">
    <p role="status" aria-live="polite" className="sr-only">{zone.isPending || formats.isPending ? "Saving…" : zone.isSuccess || formats.isSuccess ? "Saved." : ""}</p>
    {error && <Alert variant="error">{problemMessage(error)}</Alert>}

    <SettingsSection title="Location & time">
      <SettingsLinkRow icon={Location01Icon} label="Location" value={household.location?.label ?? "Not set"} onClick={onLocation} />
      <SettingsSelectRow icon={Globe02Icon} label="Time zone" value={household.timeZoneSet ? household.timeZone : automatic}
        items={zoneItems} onChange={value => zone.mutate(value === automatic ? null : value)} />
    </SettingsSection>

    <SettingsSection title="Formats" caption={preview(household)}>
      <SettingsSelectRow icon={TranslateIcon} label="Region" value={current.locale ?? automatic} items={regionItems}
        onChange={value => change({ locale: value === automatic ? null : value })} />
      <SettingsChoiceRow icon={Clock01Icon} label="Time format" value={current.hourCycle} options={hourCycles}
        onChange={hourCycle => change({ hourCycle })} />
      <SettingsSelectRow icon={Calendar03Icon} label="Week starts on" value={current.weekStart} items={weekStarts}
        onChange={weekStart => change({ weekStart })} />
      <SettingsChoiceRow icon={RulerIcon} label="Units" value={current.units} options={unitChoices} onChange={units => change({ units })} />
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
