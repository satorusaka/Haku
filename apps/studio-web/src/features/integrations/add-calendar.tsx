import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { AddressDialog, addressList, readSavedAddresses } from "./addresses"
import type { AddressItem } from "./address-entry"
import { integrationKeys, refreshIntegrations, useSaveIntegrationSettings } from "./data"

/** Haku's own Calendar extension (extensions/calendar-links): Google, Apple, Outlook and any calendar link or server. */
export const isCalendar = (provider: Pick<IntegrationProvider, "endpoint">) => provider.endpoint === "haku-runtime://haku.calendar-links"

/** Adds calendars in a dialog, in setup and in Settings: the first connects the extension, later ones join its list. */
export function useAddCalendar({ provider, connection, phone, finalFocus }: {
  provider: IntegrationProvider | undefined
  connection: Integration | undefined
  phone: boolean
  finalFocus: () => HTMLElement | null
}) {
  const client = useQueryClient()
  const setting = provider?.settings.find(item => item.type === "addresses")
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const saved = useQuery({
    queryKey: integrationKeys.connection(connection?.id ?? ""), queryFn: ({ signal }) => studioApi.integrationConnection(connection!.id, signal), enabled: Boolean(connection),
  })
  const change = useSaveIntegrationSettings(connection?.id ?? "")
  const connect = useMutation({
    mutationFn: async (first: AddressItem[]) => {
      await studioApi.createIntegration({
        kind: provider!.kind, extensionId: provider!.extensionId, endpoint: provider!.endpoint!, allowDeviceControl: provider!.controls, settings: { [setting!.key]: JSON.stringify(first) },
      })
      await refreshIntegrations(client)
    },
  })
  const { items: calendars, accounts } = readSavedAddresses(setting && saved.data?.settings?.[setting.key])
  const room = (setting?.maxItems ?? 20) - calendars.length
  return {
    setting, calendars, saved,
    // Until the saved list is read there is nothing to add to: saving would replace it.
    canAdd: Boolean(setting) && (!connection || saved.isSuccess) && room > 0,
    add: () => { setMounted(true); setOpen(true) },
    dialog: mounted && setting && provider ? <AddressDialog setting={setting} extensionId={provider.extensionId} phone={phone} open={open} onOpenChange={setOpen}
      finalFocus={finalFocus} onClosed={() => setMounted(false)} accounts={accounts} room={room}
      save={added => connection ? change.mutateAsync({ [setting.key]: addressList(calendars, accounts, added) }) : connect.mutateAsync(added)} /> : null,
  }
}
