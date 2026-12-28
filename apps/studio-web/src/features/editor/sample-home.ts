// A home for the complication picker's fixture and tests: Haku's own complications and the devices they read.
import type { V1ResolvedHouseholdDefaults } from "@haku/contracts"
import { previewInstant, type ComplicationManifest } from "@haku/contracts/widgets"
import builtinPackages from "../../../../server/src/v1/modules/widgets/builtins.json"
import type { ComplicationCatalog } from "./catalog"
import type { BindableLight } from "./widget-inspector"

const manifests = (builtinPackages as unknown as ComplicationManifest[]).filter(item => item.kind === "complication")
const id = (group: number, index: number) => `00000000-0000-4000-8000-000000${group}${String(index).padStart(4, "0")}`
export const builtinComplications: ComplicationCatalog = new Map(manifests.map((manifest, index) =>
  [id(70, index), { id: id(70, index), key: manifest.key, title: manifest.title, manifest }]))

/** A complication's own preview report; the first list's when it joins several. */
const report = (key: string) => {
  const found = Object.values(manifests.find(item => item.key === key)!.preview!.reports!)[0] as { entries?: { entry: unknown }[] }
  if (!found.entries) return found
  const { entry: _entry, ...own } = found.entries[0]!
  return own
}
export const homeAssistant = id(71, 1), busStops = id(71, 2)
const device = (index: number, label: string, icon: string, capability: string, value: unknown, more: Partial<BindableLight> = {}): BindableLight => ({
  id: id(72, index), label, icon, availability: "ready", allowDeviceControl: false, capabilities: [capability], values: { [capability]: value },
  integrationId: homeAssistant, integrationName: "Home Assistant", ...more })
const number = (index: number, label: string, icon: string, value: number, unit: string, deviceClass?: string, digits = 0) =>
  device(index, label, icon, "sensor.number.v1", { value, unit, digits }, deviceClass ? { deviceClass } : {})
const today = (time: string) => new Date(previewInstant(`${new Date().toISOString().slice(0, 10)}T${time}:00`, "Asia/Singapore")).toISOString()

export function homeResources(sensors = 0): BindableLight[] {
  return [
    device(1, "Home", "partly_cloudy_day", "weather.forecast.v1", report("haku.outside-temperature")),
    device(2, "Family", "calendar_month", "calendar.events.v1", { events: [{ id: "dentist", title: "Dentist", start: today("23:30"), end: today("23:59"), allDay: false }] }),
    device(3, "Living room speaker", "speaker", "media.playback.v1", report("haku.now-playing-reading")),
    device(4, "Shopping", "checklist", "tasks.list.v1", report("haku.to-dos-left")),
    number(10, "Living room", "device_thermostat", 22.8, "°C", "temperature", 1), number(11, "Bedroom", "device_thermostat", 24.1, "°C", "temperature", 1),
    number(12, "Bathroom", "humidity_percentage", 64, "%", "humidity"), number(13, "Phone", "battery_full", 80, "%", "battery"),
    number(14, "Home power", "bolt", 1.2, "kW", "power", 1),
    device(20, "Front door", "door_front", "sensor.state.v1", { state: "off", label: "Closed", active: false }, { deviceClass: "door" }),
    device(21, "Washer", "local_laundry_service", "sensor.state.v1", { state: "running", label: "Running", active: true }),
    device(22, "Bedroom aircon", "ac_unit", "climate.control.v1", report("haku.climate-reading")),
    device(23, "Blinds", "blinds", "cover.position.v1", report("haku.cover-reading")),
    device(24, "Lights", "lightbulb", "control.power.v1", report("haku.power-reading")),
    device(25, "Garage", "garage_home", "sensor.state.v1", null, { availability: "unavailable" }),
    device(30, "Opp Blk 210", "directions_bus", "sensor.state.v1", { state: "4", label: "4 min", active: true }, { integrationId: busStops, integrationName: "SG Bus & Trains" }),
    ...Array.from({ length: sensors }, (_, index) => number(100 + index, `Sensor ${index + 1}`, "sensors", index, "W")),
  ]
}
/** What its household defaults stand for. */
export const homeDefaults: V1ResolvedHouseholdDefaults = { calendars: [id(72, 2)], holidayCalendar: null, weather: id(72, 1), mediaPlayer: id(72, 3) }
