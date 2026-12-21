// How often a display may send a device a command (HAK-349). Each placed input carries its interval in the runtime
// snapshot, and the renderer spaces one control's commands at least that far apart while a finger drags. The server
// holds displays to it on the command route. Each provider kind lists its own intervals (integrations/providers.ts).
export { commandIntervalMs, defaultCommandIntervalMs } from '../integrations/providers.ts'

/**
 * The command route holds a display to half the interval for one device, so a client that keeps to it is never refused
 * through clock jitter or a fast acknowledgement, and a runaway one is.
 */
export const commandSpacingMs = (intervalMs: number) => Math.floor(intervalMs / 2)
