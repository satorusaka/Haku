import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Calendar03Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { useRef, useState } from "react"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { addAddressTitle, AddressDialog, addressList, readSavedAddresses } from "@/features/integrations/addresses"
import type { AddressItem } from "@/features/integrations/address-entry"
import { integrationKeys, refreshIntegrations, useIntegrations, useProviders, useSaveIntegrationSettings } from "@/features/integrations/data"
import { SetupRow } from "./setup-layout"

/** Haku's own Calendar extension (extensions/calendar-links), which setup gives a row of its own (HAK-555). */
export const isCalendar = (provider: Pick<IntegrationProvider, "endpoint">) => provider.endpoint === "haku-runtime://haku.calendar-links"

const names = new Intl.ListFormat("en-GB")
const unreachable = ["offline", "invalidCredentials", "incompatible", "disabled"]

/** Calendars in setup: the first link connects the extension, later ones join its list. */
export function CalendarRow({ provider, connection, phone }: { provider: IntegrationProvider; connection: Integration | undefined; phone: boolean }) {
  const client = useQueryClient()
  const setting = provider.settings.find(item => item.type === "addresses")
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const saved = useQuery({
    queryKey: integrationKeys.connection(connection?.id ?? ""), queryFn: ({ signal }) => studioApi.integrationConnection(connection!.id, signal), enabled: Boolean(connection),
  })
  const change = useSaveIntegrationSettings(connection?.id ?? "")
  const connect = useMutation({
    mutationFn: async (first: AddressItem[]) => {
      await studioApi.createIntegration({
        kind: provider.kind, extensionId: provider.extensionId, endpoint: provider.endpoint!, allowDeviceControl: provider.controls, settings: { [setting!.key]: JSON.stringify(first) },
      })
      await refreshIntegrations(client)
    },
  })
  if (!setting) return null
  const { items: calendars, accounts } = readSavedAddresses(saved.data?.settings?.[setting.key])
  // Until the saved list is read there is nothing to add to: saving would replace it.
  const known = !connection || saved.isSuccess
  const note = !connection ? "Google, Apple, Outlook and more"
    : unreachable.includes(connection.status) ? "Not connected. Check it in Integrations."
    : saved.isError ? "Couldn’t load your calendars." : names.format(calendars.map(({ label }) => label)) || "Loading…"
  return <>
    <SetupRow icon={<StudioIcon icon={Calendar03Icon} />} title="Calendar" note={<span role="status">{note}</span>}>
      {known && calendars.length < (setting.maxItems ?? 20) && <Button ref={button} variant={connection ? "ghost" : "outline"} size="sm"
        aria-label={connection ? "Add another calendar" : addAddressTitle(setting)} onClick={() => { setMounted(true); setOpen(true) }}>{connection ? "Add another" : "Add"}</Button>}
      {connection && !unreachable.includes(connection.status) && <StudioIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-haku-positive" />}
    </SetupRow>
    {mounted && <AddressDialog setting={setting} extensionId={provider.extensionId} phone={phone} open={open} onOpenChange={setOpen} finalFocus={() => button.current}
      onClosed={() => setMounted(false)}
      accounts={accounts} room={(setting.maxItems ?? 20) - calendars.length}
      save={added => connection ? change.mutateAsync({ [setting.key]: addressList(calendars, accounts, added) }) : connect.mutateAsync(added)} />}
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
