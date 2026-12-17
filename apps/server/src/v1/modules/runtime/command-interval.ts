// How often a display may send a device a command (HAK-349). Each placed input carries its interval in the runtime
// snapshot, and the renderer spaces one control's commands at least that far apart while a finger drags. The server
// holds displays to it on the command route.
import type { IntegrationKind } from '../integrations/catalog.ts'

/** Anything not listed: an extension's or a capability this table doesn't know yet. */
export const defaultCommandIntervalMs = 500
/** Home Assistant's own calls are cheap and its lights, players and switches answer fast; covers, climate and fans are slow. */
const homeAssistant: Record<string, number> = {
  'light.control.v1': 250, 'light.power.v1': 250, 'light.warmth.v1': 250, 'control.power.v1': 250, 'control.level.v1': 250,
  'control.number.v1': 250, 'control.mode.v1': 250, 'control.press.v1': 250, 'media.playback.v1': 250,
  'cover.position.v1': 500, 'climate.control.v1': 500, 'fan.control.v1': 400,
}
const byKind: Record<IntegrationKind, Record<string, number>> = { 'home-assistant': homeAssistant, external: {} }

/** The least time between two commands from one display to one device of an integration of `kind`, in ms. */
export function commandIntervalMs(kind: string | null | undefined, capability: string) {
  return (kind && Object.hasOwn(byKind, kind) ? byKind[kind as IntegrationKind][capability] : undefined) ?? defaultCommandIntervalMs
}

/**
 * The command route holds a display to half the interval for one device, so a client that keeps to it is never refused
 * through clock jitter or a fast acknowledgement, and a runaway one is.
 */
export const commandSpacingMs = (intervalMs: number) => Math.floor(intervalMs / 2)
