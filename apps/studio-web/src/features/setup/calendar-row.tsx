import { Calendar03Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { useRef, useState } from "react"
import type { Integration, IntegrationProvider } from "@/api/client"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { isCalendar, useAddCalendar } from "@/features/integrations/add-calendar"
import { addAddressTitle } from "@/features/integrations/addresses"
import { useIntegrations, useProviders } from "@/features/integrations/data"
import { SetupRow } from "./setup-layout"

const names = new Intl.ListFormat("en-GB")
const unreachable = ["offline", "invalidCredentials", "incompatible", "disabled"]

/** Calendars in setup, which has a row of its own for them (HAK-555). */
export function CalendarRow({ provider, connection, phone }: { provider: IntegrationProvider; connection: Integration | undefined; phone: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  const { setting, calendars, saved, canAdd, add, dialog } = useAddCalendar({ provider, connection, phone, finalFocus: () => button.current })
  if (!setting) return null
  const note = !connection ? "Google, Apple, Outlook and more"
    : unreachable.includes(connection.status) ? "Not connected. Check it in Integrations."
    : saved.isError ? "Couldn’t load your calendars." : names.format(calendars.map(({ label }) => label)) || "Loading…"
  return <>
    <SetupRow icon={<StudioIcon icon={Calendar03Icon} />} title="Calendar" note={<span role="status">{note}</span>}>
      {canAdd && <Button ref={button} variant={connection ? "ghost" : "outline"} size="sm"
        aria-label={connection ? "Add another calendar" : addAddressTitle(setting)} onClick={add}>{connection ? "Add another" : "Add"}</Button>}
      {connection && !unreachable.includes(connection.status) && <StudioIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-haku-positive" />}
    </SetupRow>
    {dialog}
  </>
}

/** The same row on setup's last page, for an Owner who came there without a calendar. It stays once they add one. */
export function SkippedCalendarRow({ phone }: { phone: boolean }) {
  const provider = useProviders().data?.find(isCalendar)
  const connection = useIntegrations().data?.find(item => item.extensionId && item.extensionId === provider?.extensionId)
  // Setup shows its steps once both lists are loaded, so the first answer is what the Owner came with.
  const [skipped] = useState(Boolean(provider) && !connection)
  return skipped && provider ? <CalendarRow provider={provider} connection={connection} phone={phone} /> : null
}
