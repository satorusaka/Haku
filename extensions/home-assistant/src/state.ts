// What the mapping reads from Home Assistant, and the text and number rules every report shares. Nothing here, or in the
// files that use it, needs a library, Node or a network: the same code runs in the extension sandbox and, until the
// built-in connection goes (HAK-524), in the server.

export type HomeAssistantState = {
  entity_id: string
  state: string
  /** ISO times. */
  last_updated: string
  /** When the state last changed, as opposed to an attribute: a cover's "Open · 12 min". */
  last_changed?: string
  attributes: Record<string, unknown>
}
/** A Home Assistant service call, without its target. */
export type ServiceCall = { domain: string; service: string; service_data?: Record<string, unknown> }
/** Dates where the household is. */
export type Zone = {
  /** The date it is there, as YYYY-MM-DD. */
  date(at: number): string
  /** When a date starts there, in milliseconds. */
  midnight(date: string): number
}

export const domainOf = (entity: string) => entity.slice(0, entity.indexOf('.'))

/** Provider text as a report allows it: control characters become spaces, and it is cut to whole characters. */
export function reportText(value: unknown, maximum: number) {
  if (typeof value !== 'string') return null
  let text = ''
  for (const character of value.replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim()) {
    if (text.length + character.length > maximum) break
    text += character
  }
  return text || null
}

export const temperature = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= -100 && value <= 200 ? value : null
export const percent = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null
export const dateOnly = /^\d{4}-\d{2}-\d{2}$/
