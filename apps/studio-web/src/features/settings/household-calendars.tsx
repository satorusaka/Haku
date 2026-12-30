import { useRef } from "react"
import { Link } from "react-router"
import { Add01Icon, Calendar01Icon, CalendarAdd01Icon, PartyIcon, PuzzleIcon } from "@hugeicons/core-free-icons"
import type { V1HouseholdDefaultsDocument, V1HouseholdSource } from "@haku/contracts"
import { problemMessage } from "@/api/errors"
import { useHouseholdDefaults, useSetHouseholdDefaults } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { SettingsSection, SettingsSelectRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { Switch } from "@/components/ui/switch"
import { isCalendar, useAddCalendar } from "@/features/integrations/add-calendar"
import { CalendarSwatch } from "@/features/integrations/calendar-color"
import { useIntegrations, useProviders } from "@/features/integrations/data"
import { CalendarListSkeleton, CalendarsHeader } from "@/features/skeletons/settings"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { sourceLabel } from "./household-settings"

// Settings › Calendars (P-HAK-17, HAK-824): which calendars widgets that follow the household show, and the one that
// marks public holidays. A new calendar starts on.

export default function HouseholdCalendars() {
  const defaults = useHouseholdDefaults()
  const phone = useMediaQuery("(width < 768px)")
  const providers = useProviders()
  const integrations = useIntegrations()
  const provider = providers.data?.find(isCalendar)
  const connection = integrations.data?.find(item => item.extensionId && item.extensionId === provider?.extensionId)
  const button = useRef<HTMLButtonElement>(null)
  const { canAdd, add, dialog } = useAddCalendar({ provider, connection, phone, finalFocus: () => button.current })
  // One button, in the empty list until there is a calendar.
  const empty = defaults.data?.sources.calendars.length === 0
  const addButton = <Menu>
    <MenuTrigger render={<Button ref={button} variant="outline" size="sm" />}><StudioIcon icon={Add01Icon} aria-hidden />Add calendar</MenuTrigger>
    <MenuPopup align="end">
      <MenuItem closeOnClick disabled={!canAdd || !integrations.isSuccess} onClick={add}><StudioIcon icon={CalendarAdd01Icon} aria-hidden />Google, Apple, Outlook or a link</MenuItem>
      <MenuItem render={<Link to="/integrations/new" />}><StudioIcon icon={PuzzleIcon} aria-hidden />Another integration</MenuItem>
    </MenuPopup>
  </Menu>
  return <>
    <CalendarsHeader action={!empty && addButton} />
    <div className="grid max-w-2xl gap-6 px-4 pb-8 text-sm sm:px-6 lg:px-10">
      {defaults.isPending ? <CalendarListSkeleton />
        : defaults.isError ? <Alert variant="error">{problemMessage(defaults.error)}</Alert>
        : empty ? <div className="rounded-xl border border-haku-divider-subtle bg-card">
          <EmptyState icon={<StudioIcon icon={Calendar01Icon} />} title="No calendars yet" action={addButton} />
        </div>
        : <CalendarList defaults={defaults.data} />}
    </div>
    {dialog}
  </>
}

const none = "none"

function CalendarList({ defaults }: { defaults: V1HouseholdDefaultsDocument }) {
  const save = useSetHouseholdDefaults()
  const calendars = [...defaults.sources.calendars].sort((a, b) => a.label.localeCompare(b.label))
  const commit = (next: Partial<V1HouseholdDefaultsDocument>) => {
    const { resolved: _resolved, sources: _sources, ...chosen } = { ...defaults, ...next }
    save.mutate(chosen)
  }
  const without = (id: string | null) => defaults.calendars.filter(item => item !== id)
  return <>
    {save.isError && <Alert variant="error">{problemMessage(save.error)}</Alert>}
    <section aria-label="Your calendars" className="grid gap-2">
      <h3 className="px-0.5 font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Your calendars</h3>
      <ul aria-label="Your calendars" className="divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle bg-card">
        {/* The holidays calendar has its own row below: it's never also in the list. */}
        {calendars.filter(item => item.id !== defaults.holidayCalendar).map(item => <CalendarRow key={item.id} item={item} on={defaults.calendars.includes(item.id)}
          onChange={on => commit({ calendars: on ? [...defaults.calendars, item.id] : without(item.id) })} />)}
      </ul>
    </section>
    <SettingsSection title="Holidays">
      <SettingsSelectRow icon={PartyIcon} label="Public holidays" value={defaults.holidayCalendar ?? none}
        items={[{ value: none, label: "None" }, ...calendars.map(item => ({ value: item.id, label: sourceLabel(item) }))]}
        onChange={value => commit(value === none ? { holidayCalendar: null } : { holidayCalendar: value, calendars: without(value) })} />
    </SettingsSection>
  </>
}

/** One calendar with its switch. One turned off in its integration can't show, whatever is chosen here. */
function CalendarRow({ item, on, onChange }: { item: V1HouseholdSource; on: boolean; onChange: (on: boolean) => void }) {
  const shown = on && item.enabled
  return <li className="flex min-h-14 items-center gap-3 px-3.5 py-2">
    {item.color && <CalendarSwatch color={item.color} className={cn(!shown && "opacity-40")} />}
    <span className="min-w-0 flex-1">
      <span className={cn("block truncate", !shown && "text-haku-secondary")}>{item.label}</span>
      <span className="block truncate text-xs text-haku-secondary">{item.enabled ? item.integrationName : `${item.integrationName} · Turned off there`}</span>
    </span>
    <Switch aria-label={`Show ${item.label}`} checked={shown} disabled={!item.enabled} onCheckedChange={next => onChange(next)} />
  </li>
}
