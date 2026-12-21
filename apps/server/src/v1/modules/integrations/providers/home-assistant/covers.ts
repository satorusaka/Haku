// Home Assistant covers as cover.position.v1 (ADR-033 amendment, covers): blinds, shades, curtains, garage doors and
// gates, with where they are, which way they are moving, and the actions each one takes. Pure functions over an entity's
// state, so the session and its tests share them. Covers also keep their generic controls (control.level.v1 or
// control.power.v1), so Sliders and Switches placed before this keep working.

export const coverPosition = 'cover.position.v1'

type Attributes = Record<string, unknown>
export type CoverState = { entity_id: string; state: string; attributes: Attributes; last_changed?: string }
type Service = { domain: 'cover'; service: string; service_data?: Record<string, unknown> }

// Home Assistant's cover feature bits. Tilt (16 to 128) is left for the More drawer.
const featureOpen = 1
const featureClose = 2
const featurePosition = 4
const featureStop = 8

/** The device classes Home Assistant gives covers. Any other value is left out of the report. */
export const coverDeviceClasses = new Set(['awning', 'blind', 'curtain', 'damper', 'door', 'garage', 'gate', 'shade', 'shutter', 'window'])
const states = new Set(['open', 'closed', 'opening', 'closing'])

const features = (value: CoverState) => {
  const bits = value.attributes.supported_features
  return typeof bits === 'number' && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0
}

/** Which cover actions an entity takes, from its feature bits. */
export function coverSupports(value: CoverState) {
  const bits = features(value)
  return { open: !!(bits & featureOpen), close: !!(bits & featureClose), stop: !!(bits & featureStop), position: !!(bits & featurePosition) }
}

/** Whether a cover can do anything at all. A fixed cover with no features has nothing to show or send. */
export function coverActs(value: CoverState) {
  return Object.values(coverSupports(value)).some(Boolean)
}

/** A cover's position as a whole 0-100 percentage, or null when it doesn't report one. */
function position(value: CoverState) {
  const raw = value.attributes.current_position
  const number = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  return typeof number === 'number' && Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : null
}

/**
 * The cover.position.v1 report, or null when the state isn't one a cover reports (unknown, unavailable). A cover that
 * stopped part way reports open, as Home Assistant does.
 */
export function coverReport(value: CoverState) {
  if (!states.has(value.state)) return null
  const deviceClass = typeof value.attributes.device_class === 'string' && coverDeviceClasses.has(value.attributes.device_class)
    ? value.attributes.device_class : null
  const changed = value.last_changed ? Date.parse(value.last_changed) : NaN
  return {
    state: value.state as 'open' | 'closed' | 'opening' | 'closing',
    position: position(value),
    since: Number.isFinite(changed) ? new Date(changed).toISOString() : null,
    deviceClass,
    supports: coverSupports(value),
  }
}

/** Whether the cover is opening or closing. */
export function coverMoving(value: CoverState) {
  return value.state === 'opening' || value.state === 'closing'
}

/**
 * The Home Assistant service for a cover.position.v1 action, or undefined when the cover doesn't take it or the
 * arguments don't fit. Stop goes straight out: it is never debounced or skipped.
 */
export function coverService(action: string, args: Record<string, unknown>, value: CoverState): Service | undefined {
  const supports = coverSupports(value)
  const keys = Object.keys(args)
  if (action === 'setPosition') {
    const target = keys.length === 1 ? args.position : undefined
    return supports.position && typeof target === 'number' && Number.isInteger(target) && target >= 0 && target <= 100
      ? { domain: 'cover', service: 'set_cover_position', service_data: { position: target } } : undefined
  }
  if (keys.length !== 0) return undefined
  if (action === 'open' && supports.open) return { domain: 'cover', service: 'open_cover' }
  if (action === 'close' && supports.close) return { domain: 'cover', service: 'close_cover' }
  if (action === 'stop' && supports.stop) return { domain: 'cover', service: 'stop_cover' }
  return undefined
}
