// THROWAWAY MOCK. Sample connections; widgets, descriptions and access come from the real manifests.
import { useEffect } from "react"
import { registryOf } from "@haku/browser/widget-runtime"
import type { V1ExtensionManifest } from "@haku/contracts"
import type { WidgetManifest } from "@haku/contracts/widgets"
import { HakuIcon } from "@haku/renderer-react"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import builtins from "../../../../../server/src/v1/modules/widgets/builtins.json"
import haManifest from "../../../../../../extensions/home-assistant/haku-extension.json"
import immichManifest from "../../../../../../extensions/immich/haku-extension.json"
import bus from "./data/bus.png"

const files = import.meta.glob("./data/*.json", { eager: true, import: "default" }) as Record<string, unknown>
const own = (prefix: string) => Object.entries(files).filter(([path]) => path.startsWith(`./data/${prefix}.`) && path.endsWith(".widget.json")).map(([, value]) => value as WidgetManifest)
const builtin = (...keys: string[]) => keys.map(key => (builtins as { key: string }[]).find(item => item.key === `haku.${key}`) as unknown as WidgetManifest)
export const registry = registryOf({ capabilities: Object.entries(files).filter(([path]) => path.endsWith(".capability.json")).map(([, value]) => value) as never })
const filled = (manifest: { runtime: object }) => ({ ...manifest, runtime: { network: [], local: [], addresses: [], sendTo: {}, storageBytes: 1_048_576, actions: false, ...manifest.runtime } }) as unknown as V1ExtensionManifest
export const manifests = { home: filled({ ...haManifest, runtime: { ...haManifest.runtime, oauth: undefined } }), immich: filled(immichManifest) }
/** How many built-in widgets a connection with these capabilities can fill. */
const fills = (test: RegExp) => (builtins as unknown as { inputs?: Record<string, { capability: string }> }[]).filter(({ inputs }) => Object.values(inputs ?? {}).some(input => test.test(input.capability))).length

export type Provider = {
  id: string; title: string; from: string; description: string; icon: string; color: string; image?: string
  brings: string; needs: string; widgets: WidgetManifest[]; count?: number; first?: number; total?: number; problem?: string
}
export const providers: Provider[] = [
  { id: "home", title: "Home Assistant", from: "Comes with Haku", description: "Lights, climate, media, sensors and calendars from your Home Assistant server.", icon: "home", color: "#1692c9", brings: "Devices", needs: "Sign-in", widgets: builtin("lamp", "climate", "media", "switch", "sensor-graph", "fan"), total: fills(/^(?!haku)/), count: 2, first: 1 },
  { id: "calendar", title: "Calendar", from: "Comes with Haku", description: "Google, Apple, Outlook and other calendars.", icon: "calendar_month", color: "#d9483b", brings: "Calendars", needs: "A link", widgets: builtin("up-next", "month", "week", "three-days"), total: fills(/^calendar/), count: 1 },
  { id: "weather", title: "Weather", from: "Comes with Haku", description: "The weather where you live, from Open-Meteo.", icon: "partly_cloudy_day", color: "#3d7be0", brings: "Forecasts", needs: "Nothing", widgets: builtin("weather", "hourly", "daily"), total: fills(/^weather/), count: 1, first: 1 },
  { id: "immich", title: "Immich", from: "Comes with Haku", description: "Photo backgrounds and library stats from your own Immich server.", icon: "photo_library", color: "#7a4fd0", brings: "Photos", needs: "API key", widgets: own("haku.immich"), count: 1, problem: "API key refused" },
  { id: "feeds", title: "Feeds", from: "Comes with Haku", description: "Headlines from news sites and blogs, by RSS.", icon: "rss_feed", color: "#d9731a", brings: "Headlines", needs: "A link", widgets: own("haku.feeds") },
  { id: "bus", title: "Singapore bus arrivals", from: "Extension", description: "Live arrival times for the bus stops near you, from LTA DataMall.", icon: "directions_bus", color: "#0f8f5f", image: bus, brings: "Bus stops", needs: "API key", widgets: own("satorusaka.sgbus"), count: 1 },
]
export const catalog: Provider[] = [
  { id: "jellyfin", title: "Jellyfin", from: "satorusaka", description: "Who is watching, where you left off and what’s new, from your own Jellyfin.", icon: "smart_display", color: "#6b5bd6", brings: "Films, shows", needs: "API key", widgets: own("satorusaka.jellyfin") },
  { id: "kuma", title: "Uptime Kuma", from: "satorusaka", description: "Which of your services are up, how they have been doing and what went wrong.", icon: "monitor_heart", color: "#2f9e5b", brings: "Services", needs: "Password", widgets: own("satorusaka.kuma"), first: 1 },
  { id: "beszel", title: "Beszel", from: "satorusaka", description: "Your servers and containers, from your own Beszel hub.", icon: "dns", color: "#4a5568", brings: "Servers", needs: "API key", widgets: own("satorusaka.beszel"), first: 1 },
]
export const providerOf = (id: string) => [...providers, ...catalog].find(item => item.id === id)!

export type Tone = "positive" | "warning" | "neutral" | "danger"
export type Connection = {
  id: string; provider: string; name: string; status: string; tone: Tone; count: number; brings: string; usedBy: string[]; contact: string; fix?: string
}
export const connections: Connection[] = [
  { id: "immich", provider: "immich", name: "Immich", status: "API key refused", tone: "danger", count: 4, brings: "Photos, library stats", usedBy: ["Hallway"], contact: "Today, 09:12", fix: "Replace key" },
  { id: "cabin", provider: "home", name: "Cabin", status: "Offline since 14:05", tone: "warning", count: 38, brings: "Lights, climate, sensors", usedBy: [], contact: "Today, 14:05", fix: "Reconnect" },
  { id: "calendar", provider: "calendar", name: "Calendar", status: "Connected", tone: "positive", count: 5, brings: "Calendars", usedBy: ["Kitchen", "Hallway"], contact: "4 min ago" },
  { id: "home", provider: "home", name: "Home", status: "Connected", tone: "positive", count: 214, brings: "Lights, switches, climate +6", usedBy: ["Kitchen", "Living room", "Bedroom"], contact: "Just now" },
  { id: "bus", provider: "bus", name: "Singapore bus arrivals", status: "Connected", tone: "positive", count: 3, brings: "Bus stops", usedBy: ["Kitchen"], contact: "Just now" },
  { id: "weather", provider: "weather", name: "Weather", status: "Connected", tone: "positive", count: 2, brings: "Forecasts", usedBy: ["Kitchen", "Living room", "Bedroom", "Hallway"], contact: "11 min ago" },
]

export function Logo({ provider, size = 40 }: { provider: Provider; size?: number }) {
  useIconCatalog()
  useEffect(() => { void loadIconCatalog() }, [])
  const shape = { width: size, height: size, borderRadius: size / 4 }
  if (provider.image) return <img alt="" src={provider.image} style={shape} className="shrink-0" />
  return <span aria-hidden style={{ ...shape, background: provider.color }} className="grid shrink-0 place-items-center text-white"><HakuIcon name={provider.icon} width={size * 0.56} height={size * 0.56} /></span>
}

export type Resource = { label: string; kind: string; widgets: number; status?: "Ready" | "Unavailable" | "Off"; part?: boolean }
export const kinds: { id: string; label: string; icon: string; count: number }[] = [
  { id: "lights", label: "Lights", icon: "lightbulb", count: 24 }, { id: "switches", label: "Switches and controls", icon: "toggle_on", count: 31 },
  { id: "climate", label: "Climate", icon: "thermostat", count: 9 }, { id: "media", label: "Media players", icon: "speaker", count: 6 },
  { id: "covers", label: "Covers", icon: "blinds", count: 5 }, { id: "fans", label: "Fans", icon: "mode_fan", count: 4 },
  { id: "sensors", label: "Sensors", icon: "sensors", count: 129 }, { id: "calendars", label: "Calendars", icon: "calendar_month", count: 5 },
  { id: "weather", label: "Weather", icon: "partly_cloudy_day", count: 1 },
]
export const resources: Resource[] = [
  { label: "Bedside lamp", kind: "lights", widgets: 1 }, { label: "Dining pendant", kind: "lights", widgets: 2 }, { label: "Hallway ceiling", kind: "lights", widgets: 0, status: "Unavailable" },
  { label: "Kitchen counter", kind: "lights", widgets: 3 }, { label: "Porch light", kind: "lights", widgets: 0, status: "Off" },
  { label: "Bedroom AC", kind: "climate", widgets: 1 }, { label: "Fan mode", kind: "climate", widgets: 0, part: true }, { label: "Target temperature", kind: "climate", widgets: 1, part: true },
  { label: "Living room AC", kind: "climate", widgets: 1 },
  { label: "Kitchen speaker", kind: "media", widgets: 2 }, { label: "Living room TV", kind: "media", widgets: 1 },
]
