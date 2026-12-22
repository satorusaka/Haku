import { useMutation, useQueryClient } from "@tanstack/react-query"
import { SunCloud01Icon } from "@hugeicons/core-free-icons"
import { useEffect, useRef, useState } from "react"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import type { BindableLight } from "@/features/editor/widget-inspector"
import { integrationKeys, refreshIntegrations } from "@/features/integrations/data"
import { useSession } from "@/session/session"
import { SetupRow } from "./setup-layout"

/** Haku's own Weather extension (extensions/open-meteo), the one integration setup connects by itself (HAK-520). */
export const isWeather = (provider: Pick<IntegrationProvider, "endpoint">) => provider.endpoint === "haku-runtime://haku.open-meteo"

const capability = "weather.forecast.v1"
const words: Record<string, string> = {
  sunny: "sunny", "clear-night": "clear", "partly-cloudy": "partly cloudy", cloudy: "cloudy", fog: "foggy", rainy: "raining", pouring: "pouring",
  lightning: "stormy", "lightning-rainy": "stormy", snowy: "snowing", "snowy-rainy": "sleet", hail: "hail", windy: "windy",
}
function reading(resources: readonly BindableLight[]) {
  for (const { values } of resources) {
    const report = values?.[capability] as { credit?: string; temperature?: number | null; condition?: string | null } | null | undefined
    if (report?.credit !== "Open-Meteo" || typeof report.temperature !== "number") continue
    const condition = words[report.condition ?? ""]
    return `${Math.round(report.temperature)}°${condition ? ` and ${condition}` : ""} · Open-Meteo`
  }
}

/** The Owner turned Weather off: coming back to this step doesn't turn it on again. */
const offKey = (accountId: string) => `haku.setup.${accountId}.weather`
function readOff(accountId: string) {
  try { return localStorage.getItem(offKey(accountId)) === "off" } catch { return false }
}
function keepOff(accountId: string, off: boolean) {
  try { if (off) localStorage.setItem(offKey(accountId), "off"); else localStorage.removeItem(offKey(accountId)) } catch { /* Private browsing: kept until the page closes. */ }
}

/** Weather in setup: on by itself once Haku knows where home is, with a switch. */
export function WeatherRow({ provider, connection, resources, located, hasWeather, onLocate }: {
  provider: IntegrationProvider
  connection: Integration | undefined
  resources: readonly BindableLight[]
  /** Whether the household has a location, which the forecast is for. */
  located: boolean
  /** Whether widgets already have weather to follow, from any integration. */
  hasWeather: boolean
  onLocate: () => void
}) {
  const client = useQueryClient()
  const { account } = useSession()
  const [off, setOff] = useState(() => readOff(account.id))
  const started = useRef(false)
  const turn = useMutation({
    mutationFn: async (on: boolean) => {
      if (on) {
        const { kind, extensionId, endpoint } = provider
        await studioApi.createIntegration({ kind, extensionId: extensionId!, endpoint: endpoint!, allowDeviceControl: false })
      } else if (connection) {
        await studioApi.retireIntegration(connection.id)
        await client.cancelQueries({ queryKey: integrationKeys.list })
        client.setQueryData<Integration[]>(integrationKeys.list, current => current?.filter(item => item.id !== connection.id))
      }
      await refreshIntegrations(client)
    },
  })
  const { mutate } = turn
  function choose(on: boolean) {
    setOff(!on)
    keepOff(account.id, !on)
    started.current = true
    mutate(on)
  }
  const automatic = located && !connection && !hasWeather && !off
  useEffect(() => {
    if (!automatic || started.current) return
    started.current = true
    mutate(true)
  }, [automatic, mutate])

  const on = turn.isPending ? turn.variables : Boolean(connection)
  const note = turn.isError ? turn.variables ? "Couldn’t reach Open-Meteo. Try again." : "Couldn’t turn it off. Try again."
    : !on ? located ? "From Open-Meteo" : "Needs your home location"
    : connection && ["offline", "incompatible", "disabled"].includes(connection.status) ? "Can’t reach Open-Meteo right now"
    : reading(resources) ?? "Checking the weather…"
  return <SetupRow icon={<StudioIcon icon={SunCloud01Icon} />} title="Weather" note={<span role="status">{note}</span>}>
    {!located && !connection
      ? <Button variant="outline" size="sm" onClick={() => { setOff(false); keepOff(account.id, false); onLocate() }}>Set location</Button>
      : <Switch aria-label="Weather" checked={on} disabled={turn.isPending} onCheckedChange={choose} />}
  </SetupRow>
}
