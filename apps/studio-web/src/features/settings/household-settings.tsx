import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Calendar01Icon, Calendar03Icon, Clock01Icon, Globe02Icon, Location01Icon, LockPasswordIcon, MusicNote01Icon, PartyIcon, Rocket01Icon, RulerIcon, SunCloud01Icon, TranslateIcon } from "@hugeicons/core-free-icons"
import { useNavigate } from "react-router"
import type { V1Household, V1HouseholdDefaultsDocument, V1HouseholdFormats, V1HouseholdSource } from "@haku/contracts"
import { householdFormats } from "@haku/renderer-react"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, studioHourCycle, useHousehold, useHouseholdDefaults, useSetHouseholdDefaults } from "@/api/queries"
import { PageHeader } from "@/components/haku/page-header"
import { SettingsChoiceRow, SettingsLinkRow, SettingsSelectRow, SettingsSection } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { HouseholdDialog } from "@/features/displays/household-dialog"
import { PinDialog } from "./pin-dialog"
import { LiveShell } from "@/features/live-shell"
import { useSetUpdatePolicy, useUpdatePolicy } from "@/features/extensions/data"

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
  const [pinOpen, setPinOpen] = useState(false)
  return <LiveShell title="Settings" section="settings">
    <PageHeader title="Settings" />
    <div className="grid max-w-2xl gap-6 px-4 pb-8 text-sm sm:px-6 lg:px-10">
      {household.isPending ? <p role="status" className="flex items-center gap-2 text-haku-secondary"><Spinner />Loading settings…</p>
        : household.isError ? <Alert variant="error">{problemMessage(household.error)}</Alert>
        : <>
          <SettingsForm household={household.data} onLocation={() => setLocationOpen(true)} />
          <DefaultsSection />
          <SettingsSection title="Displays">
            <SettingsLinkRow icon={LockPasswordIcon} label="Settings PIN" note="Asked before a display's settings open"
              value={household.data.pinSet ? "On" : "Off"} onClick={() => setPinOpen(true)} />
          </SettingsSection>
          <ExtensionsSection />
        </>}
    </div>
    <HouseholdDialog household={household.data} open={locationOpen} onOpenChange={setLocationOpen} />
    <PinDialog pinSet={household.data?.pinSet ?? false} open={pinOpen} onOpenChange={setPinOpen} />
  </LiveShell>
}

/** Location, time zone and formats, saved as they change. Guided setup shows it too. */
export function SettingsForm({ household, onLocation }: { household: V1Household; onLocation: () => void }) {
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

const none = "none"

/** A source's name in a picker, marked when it's switched off. */
const sourceLabel = (source: V1HouseholdSource) => source.enabled ? source.label : `${source.label} (off)`

/** Defaults (P-HAK-17): what widgets that follow the household show. */
function DefaultsSection() {
  const navigate = useNavigate()
  const defaults = useHouseholdDefaults()
  const save = useSetHouseholdDefaults()
  if (defaults.isPending) return null
  if (defaults.isError) return <Alert variant="error">{problemMessage(defaults.error)}</Alert>
  const current = defaults.data
  const { sources, resolved } = current
  const change = (next: Partial<V1HouseholdDefaultsDocument>) => {
    const { resolved: _resolved, sources: _sources, ...chosen } = { ...current, ...next }
    save.mutate(chosen)
  }
  const nameOf = (list: readonly V1HouseholdSource[], id: string | null) => list.find(item => item.id === id)?.label
  const automaticItem = (list: readonly V1HouseholdSource[], id: string | null) => {
    const name = nameOf(list, id)
    return { value: automatic, label: name ? `Automatic (${name})` : "Automatic" }
  }
  const count = current.calendars.length
  return <>
    {save.isError && <Alert variant="error">{problemMessage(save.error)}</Alert>}
    <SettingsSection title="Defaults">
      <SettingsLinkRow icon={Calendar01Icon} label="Calendars" value={count ? `${count} ${count === 1 ? "calendar" : "calendars"}` : "None"}
        onClick={() => navigate("/settings/calendars")} />
      <SettingsSelectRow icon={PartyIcon} label="Holidays" value={current.holidayCalendar ?? none}
        items={[{ value: none, label: "None" }, ...sources.calendars.map(item => ({ value: item.id, label: sourceLabel(item) }))]}
        onChange={value => change({ holidayCalendar: value === none ? null : value, calendars: current.calendars.filter(id => id !== value) })} />
      <SettingsSelectRow icon={SunCloud01Icon} label="Weather" value={current.weather ?? automatic}
        items={[automaticItem(sources.weather, current.weather ? null : resolved.weather), ...sources.weather.map(item => ({ value: item.id, label: sourceLabel(item) }))]}
        onChange={value => change({ weather: value === automatic ? null : value })} />
      <SettingsSelectRow icon={MusicNote01Icon} label="Media player" value={current.mediaPlayer ?? automatic}
        items={[automaticItem(sources.mediaPlayer, current.mediaPlayer ? null : resolved.mediaPlayer), ...sources.mediaPlayer.map(item => ({ value: item.id, label: sourceLabel(item) }))]}
        onChange={value => change({ mediaPlayer: value === automatic ? null : value })} />
    </SettingsSection>
  </>
}

const updatePolicies = [{ value: "automatic", label: "Automatically" }, { value: "notify", label: "Notify me" }] as const

/** The household's extension update rule (HAK-399), which each extension follows unless it has its own. */
function ExtensionsSection() {
  const policy = useUpdatePolicy()
  const setPolicy = useSetUpdatePolicy()
  return <>
    <SettingsSection title="Extensions">
      <SettingsSelectRow icon={Rocket01Icon} label="Install updates" note="3–5 AM, fixes only. Your own repositories notify you." disabled={!policy.data || setPolicy.isPending}
        value={policy.data ?? null} placeholder="Loading…" items={updatePolicies} onChange={next => setPolicy.mutate(next)} />
    </SettingsSection>
    {setPolicy.isError && <Alert variant="error" role="alert">{problemMessage(setPolicy.error)}</Alert>}
  </>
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
