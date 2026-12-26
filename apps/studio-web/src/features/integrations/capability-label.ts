/** What a resource is, in a word or two, by the capability it is used for. */
const labels: Record<string, string> = {
  "control.power.v1": "switch", "control.level.v1": "dimmer or level", "control.number.v1": "number", "control.press.v1": "button or scene",
  "control.mode.v1": "mode list", "cover.position.v1": "cover", "fan.control.v1": "fan", "light.control.v1": "light", "light.power.v1": "light",
  "light.warmth.v1": "light with warmth", "sensor.number.v1": "sensor", "sensor.state.v1": "state sensor", "media.playback.v1": "media player",
  "calendar.events.v1": "calendar", "calendar.range.v1": "calendar", "climate.control.v1": "climate", "weather.forecast.v1": "weather",
  "tasks.list.v1": "to-do list",
  "haku.status.v1": "Haku status", "haku.integrations.v1": "Haku integrations", "haku.displays.v1": "Haku displays", "haku.updates.v1": "Haku updates",
}

export const capabilityLabel = (capability: string): string | undefined => Object.hasOwn(labels, capability) ? labels[capability] : undefined
