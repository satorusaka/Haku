import {
  householdDefaultCapabilities, v1FollowsHousehold, v1HouseholdBindingFor, type V1Binding, type V1Configuration, type V1HouseholdDefaults, type V1HouseholdDefaultsDocument, type V1HouseholdSource, type V1ResolvedHouseholdDefaults,
} from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { calendarColor } from '../spaces/resources.ts'

// Household defaults (HAK-472, doc 00 in P-HAK-17). Migration 0110 keeps them current as connections add and retire
// resources: a new calendar joins the list, one the Owner switched off stays out (0144), and a retired resource leaves
// every default.

type Queryable = Pick<PoolClient, 'query'>

type ChosenAndResolved = Omit<V1HouseholdDefaultsDocument, 'sources'>

/** The defaults with what each default can pick from, for Settings. */
export async function readHouseholdDefaultsDocument(db: Queryable): Promise<V1HouseholdDefaultsDocument> {
  const sources = async (capability: string) => (await db.query<V1HouseholdSource & { color: V1HouseholdSource['color'] | null }>(`
    SELECT resource.id, resource.label, integration.name AS "integrationName",
      integration.enabled AND resource.enablement_id IS NOT NULL AS enabled, ${calendarColor} AS color
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE resource.retired_at IS NULL AND $1 = ANY(resource.capabilities)
    ORDER BY integration.created_at, resource.catalog_order NULLS LAST, lower(resource.label), resource.id
  `, [capability])).rows.map(({ color, ...source }) => color ? { ...source, color } : source)
  return {
    ...await readHouseholdDefaults(db),
    sources: {
      calendars: await sources(householdDefaultCapabilities.calendars),
      weather: await sources(householdDefaultCapabilities.weather),
      mediaPlayer: await sources(householdDefaultCapabilities.mediaPlayer),
    },
  }
}

export async function readHouseholdDefaults(db: Queryable): Promise<ChosenAndResolved> {
  const { rows: [row] } = await db.query<{
    holidayCalendar: string | null; weather: string | null; mediaPlayer: string | null
  }>(`
    SELECT holiday_calendar_id AS "holidayCalendar",
      weather_resource_id AS weather, media_player_resource_id AS "mediaPlayer"
    FROM haku_v1.household_settings WHERE singleton
  `)
  const { rows: calendars } = await db.query<{ id: string }>(
    'SELECT resource_id AS id FROM haku_v1.household_calendars ORDER BY position, resource_id')
  const chosen: V1HouseholdDefaults = {
    calendars: calendars.map(calendar => calendar.id),
    holidayCalendar: row?.holidayCalendar ?? null,
    weather: row?.weather ?? null,
    mediaPlayer: row?.mediaPlayer ?? null,
  }
  return { ...chosen, resolved: await resolveHouseholdDefaults(db, chosen) }
}

/** Resources a widget may use now: current, enabled, from a current, enabled connection, with the capability. */
async function usable(db: Queryable, capability: string, ids: string[] | null) {
  const { rows } = await db.query<{ id: string }>(`
    SELECT resource.id FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
    WHERE resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL AND $1 = ANY(resource.capabilities)
      AND ($2::uuid[] IS NULL OR resource.id = ANY($2::uuid[]))
    ORDER BY integration.created_at, resource.catalog_order NULLS LAST, lower(resource.label), resource.id
  `, [capability, ids])
  return rows.map(row => row.id)
}

/**
 * What the defaults stand for now. A disabled calendar stays in the list but is left out until it is enabled again;
 * Automatic, or a chosen source that can't be used, is the first usable source of the connection added first.
 */
export async function resolveHouseholdDefaults(db: Queryable, chosen: V1HouseholdDefaults): Promise<V1ResolvedHouseholdDefaults> {
  const calendars = new Set(await usable(db, householdDefaultCapabilities.calendars, chosen.calendars))
  const holiday = chosen.holidayCalendar && (await usable(db, householdDefaultCapabilities.holidayCalendar, [chosen.holidayCalendar]))[0]
  const single = async (capability: string, id: string | null) =>
    (id ? (await usable(db, capability, [id]))[0] : undefined) ?? (await usable(db, capability, null))[0] ?? null
  return {
    calendars: chosen.calendars.filter(id => calendars.has(id)),
    holidayCalendar: holiday || null,
    weather: await single(householdDefaultCapabilities.weather, chosen.weather),
    mediaPlayer: await single(householdDefaultCapabilities.mediaPlayer, chosen.mediaPlayer),
  }
}

/** Saves the Owner's choice. Every resource must be current and have the default's capability. */
export async function saveHouseholdDefaults(db: PoolClient, defaults: V1HouseholdDefaults): Promise<V1HouseholdDefaultsDocument> {
  // Serialize with the triggers that add new calendars.
  await db.query('SELECT 1 FROM haku_v1.household_settings WHERE singleton FOR UPDATE')
  const issues: { path: string; code: string; message: string }[] = []
  const check = async (path: string, capability: string, ids: string[]) => {
    if (!ids.length) return
    const { rows } = await db.query<{ id: string }>(`
      SELECT id FROM haku_v1.resources WHERE id = ANY($1::uuid[]) AND retired_at IS NULL AND $2 = ANY(capabilities)
    `, [ids, capability])
    const found = new Set(rows.map(row => row.id))
    ids.forEach((id, index) => {
      if (!found.has(id)) issues.push({ path: path === '/calendars' ? `${path}/${index}` : path, code: 'INCOMPATIBLE_RESOURCE', message: 'Choose a current resource of the right kind.' })
    })
  }
  await check('/calendars', householdDefaultCapabilities.calendars, defaults.calendars)
  await check('/holidayCalendar', householdDefaultCapabilities.holidayCalendar, defaults.holidayCalendar ? [defaults.holidayCalendar] : [])
  await check('/weather', householdDefaultCapabilities.weather, defaults.weather ? [defaults.weather] : [])
  await check('/mediaPlayer', householdDefaultCapabilities.mediaPlayer, defaults.mediaPlayer ? [defaults.mediaPlayer] : [])
  if (issues.length) throw new V1Problem(422, 'INVALID_DEFAULTS', 'Unprocessable Content', undefined, { issues })

  // The holidays calendar shows its days as holidays, so it isn't also one of the household's calendars.
  const calendars = defaults.calendars.filter(id => id !== defaults.holidayCalendar)
  await db.query('DELETE FROM haku_v1.household_calendars')
  if (calendars.length) {
    await db.query(`
      INSERT INTO haku_v1.household_calendars (resource_id, position)
      SELECT id, (position - 1)::integer FROM unnest($1::uuid[]) WITH ORDINALITY AS item(id, position)
    `, [calendars])
  }
  // Every other calendar connected now is switched off, and stays so if it goes away and comes back.
  await db.query(`
    DELETE FROM haku_v1.household_calendars_off AS off USING haku_v1.resources AS resource
    WHERE resource.id = off.resource_id AND resource.retired_at IS NULL
  `)
  await db.query(`
    INSERT INTO haku_v1.household_calendars_off (resource_id)
    SELECT id FROM haku_v1.resources
    WHERE retired_at IS NULL AND $1 = ANY(capabilities) AND NOT id = ANY($2::uuid[]) AND id IS DISTINCT FROM $3::uuid
    ON CONFLICT (resource_id) DO NOTHING
  `, [householdDefaultCapabilities.calendars, calendars, defaults.holidayCalendar])
  await db.query(`
    UPDATE haku_v1.household_settings SET holiday_calendar_id = $1, weather_resource_id = $2, media_player_resource_id = $3
    WHERE singleton
  `, [defaults.holidayCalendar, defaults.weather, defaults.mediaPlayer])
  return readHouseholdDefaultsDocument(db)
}

type Inputs = Record<string, { capability: string; multiple?: unknown }>

/**
 * The configuration with every input that follows the household (P-HAK-17) bound to what the household's default is
 * now. Publish checks and binds this; the revision keeps the marker, so the next publish follows the default again.
 */
export async function expandHouseholdBindings(db: Queryable, configuration: V1Configuration,
  inputsOf: (definitionId: string) => Inputs | undefined): Promise<V1Configuration> {
  const follows = (bindings: Record<string, V1Binding>) => Object.values(bindings).some(binding => v1FollowsHousehold(binding))
  if (!configuration.pages.some(page => page.widgets.some(widget =>
    follows(widget.bindings) || Object.values(widget.complications ?? {}).some(item => follows(item.bindings))))) return configuration
  const resolved = (await readHouseholdDefaults(db)).resolved
  const expand = (bindings: Record<string, V1Binding>, definitionId: string) => {
    const inputs = inputsOf(definitionId)
    return Object.fromEntries(Object.entries(bindings).map(([key, binding]) => {
      if (!v1FollowsHousehold(binding)) return [key, binding]
      const input = inputs && Object.hasOwn(inputs, key) ? inputs[key] : undefined
      return [key, input ? v1HouseholdBindingFor(input.capability, Boolean(input.multiple), resolved) : null]
    }))
  }
  return {
    ...configuration,
    pages: configuration.pages.map(page => ({
      ...page,
      widgets: page.widgets.map(widget => ({
        ...widget,
        bindings: expand(widget.bindings, widget.definitionId),
        ...(widget.complications ? { complications: Object.fromEntries(Object.entries(widget.complications).map(([slot, item]) =>
          [slot, { ...item, bindings: expand(item.bindings, item.definitionId) }])) } : {}),
      })),
    })),
  }
}
