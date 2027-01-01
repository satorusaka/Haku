// Household Units (ADR-040): temperatures convert between °C and °F on the way to displays and Studio, and back on the way
// to the device. Sources keep reporting in their own unit; the observation cache holds what they sent.
import type { V1HouseholdFormats } from '@haku/contracts'
import type { PoolClient } from 'pg'

type Units = V1HouseholdFormats['units']
type Unit = '°C' | '°F'
type Report = Record<string, unknown>

const isRecord = (value: unknown): value is Report => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const temperatureUnit = (value: unknown): Unit | null => value === '°C' || value === '°F' ? value : null

/** The unit a household's Units ask for, or null for Automatic. */
export function wantedUnit(units: Units): Unit | null {
  return units === 'metric' ? '°C' : units === 'imperial' ? '°F' : null
}

const toWanted = (value: number, from: Unit, to: Unit) => from === to ? value : to === '°F' ? value * 9 / 5 + 32 : (value - 32) * 5 / 9
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits
/** A converted reading keeps a tenth, which is finer than any widget shows. */
const reading = (value: unknown, from: Unit, to: Unit) => isNumber(value) ? round(toWanted(value, from, to), 1) : value

/** A settable range in the new unit: whole °F, or half °C, inside the device's range. */
function range(report: Report, from: Unit, to: Unit, valueKey: string) {
  const step = to === '°F' ? 1 : 0.5
  const min = isNumber(report.min) ? Math.ceil(toWanted(report.min, from, to) / step - 1e-9) * step : report.min
  const max = isNumber(report.max) ? Math.floor(toWanted(report.max, from, to) / step + 1e-9) * step : report.max
  const value = report[valueKey]
  return {
    min, max, step,
    [valueKey]: isNumber(value) ? round(Math.round(toWanted(value, from, to) / step) * step, 1) : value,
  }
}

/** A capability's report in the household's unit. Reports in another unit, or of other capabilities, are unchanged. */
export function convertReport(capability: string, value: unknown, units: Units): unknown {
  const to = wantedUnit(units)
  if (!to || !isRecord(value)) return value
  const from = temperatureUnit(value.unit)
  if (!from || from === to) return value
  switch (capability) {
    case 'weather.forecast.v1': return {
      ...value, unit: to,
      temperature: reading(value.temperature, from, to), high: reading(value.high, from, to), low: reading(value.low, from, to),
      ...('feelsLike' in value ? { feelsLike: reading(value.feelsLike, from, to) } : {}),
      ...Object.fromEntries(['hourly', 'today'].flatMap(key => Array.isArray(value[key])
        ? [[key, value[key].map(hour => isRecord(hour) ? { ...hour, temperature: reading(hour.temperature, from, to) } : hour)]] : [])),
      ...(Array.isArray(value.daily) ? { daily: value.daily.map(day => isRecord(day) ? { ...day, high: reading(day.high, from, to), low: reading(day.low, from, to) } : day) } : {}),
    }
    case 'climate.control.v1': return { ...value, unit: to, current: reading(value.current, from, to), ...range(value, from, to, 'target') }
    case 'control.number.v1': return { ...value, unit: to, ...range(value, from, to, 'value') }
    case 'sensor.number.v1': return { ...value, unit: to, value: reading(value.value, from, to) }
    default: return value
  }
}

/**
 * A command's arguments in the device's own unit, from a display that sent them in the household's. The target lands on
 * the device's step, so a confirmation compares like with like.
 */
export function sourceArgs(capability: string, action: string, args: Record<string, unknown>, report: unknown, units: Units) {
  const shown = wantedUnit(units)
  const key = capability === 'climate.control.v1' && action === 'setTarget' ? 'target'
    : capability === 'control.number.v1' && action === 'setValue' ? 'value' : null
  if (!shown || !key || !isRecord(report) || !isNumber(args[key])) return args
  const device = temperatureUnit(report.unit)
  if (!device || device === shown) return args
  let value = toWanted(args[key], shown, device)
  if (isNumber(report.step) && report.step > 0) {
    const base = isNumber(report.min) ? report.min : 0
    value = base + Math.round((value - base) / report.step) * report.step
  }
  if (isNumber(report.min)) value = Math.max(report.min, value)
  if (isNumber(report.max)) value = Math.min(report.max, value)
  return { ...args, [key]: round(value, 3) }
}

export async function readHouseholdUnits(db: Pick<PoolClient, 'query'>): Promise<Units> {
  const { rows: [row] } = await db.query<{ units: string }>('SELECT units FROM haku_v1.household_settings WHERE singleton')
  return row?.units === 'metric' || row?.units === 'imperial' ? row.units : 'auto'
}
