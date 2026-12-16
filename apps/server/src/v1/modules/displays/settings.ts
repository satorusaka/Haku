import {
  defaultDisplaySettings, v1DisplaySettingsSchema, v1HouseholdFormatsSchema, v1StoredV3PackageSchema, v2SettingValueIssue, v2WidgetPackageSchema,
  type V1DisplaySettings, type V1DisplaySettingsDocument, type V1Household, type V1HouseholdFormats, type V1HouseholdLocation, type V1RuntimeSettings,
} from '@haku/contracts'
import { isWidget, reactionChangeIssue, validateSettings, type V3Role } from '@haku/contracts/v3'
import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { missingImages } from '../backgrounds/images.ts'
import { appearanceSchedule, sunTable } from './solar.ts'
import { readDisplay } from './store.ts'

// Display settings on the server (ADR-030) and the household location for sunrise and sunset (ADR-027).

const derive = promisify(pbkdf2)
export const pinIterations = 100_000
export const maximumSettingsVersion = 2_147_483_646

type SettingsRow = { version: number; settings: unknown; pin_salt: Buffer | null; pin_hash: Buffer | null; pin_iterations: number | null }
type HouseholdRow = {
  version: number; location_label: string | null; latitude: number | null; longitude: number | null; time_zone: string | null
  locale: string | null; hour_cycle: string; units: string; week_start: string
}

/** The server's own time zone, used when the Owner hasn't set a household location. */
export function serverTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export async function readSettingsRow(db: PoolClient, displayId: string, lock = false) {
  const { rows: [row] } = await db.query<SettingsRow>(
    `SELECT version, settings, pin_salt, pin_hash, pin_iterations FROM haku_v1.display_settings WHERE display_id = $1${lock ? ' FOR UPDATE' : ''}`,
    [displayId],
  )
  return {
    version: row?.version ?? 0,
    // Parsing fills in defaults for settings added since the row was written.
    settings: row ? v1DisplaySettingsSchema.parse(row.settings) : defaultDisplaySettings,
    pin: row?.pin_hash && row.pin_salt && row.pin_iterations
      ? { salt: row.pin_salt.toString('base64url'), hash: row.pin_hash.toString('base64url'), iterations: row.pin_iterations }
      : null,
  }
}

export async function readHousehold(db: Pick<PoolClient, 'query'>): Promise<V1Household> {
  const { rows: [row] } = await db.query<HouseholdRow>(
    'SELECT version, location_label, latitude, longitude, time_zone, locale, hour_cycle, units, week_start FROM haku_v1.household_settings WHERE singleton',
  )
  // The time zone can be set without a location (ADR-040); a location always has one.
  const location: V1HouseholdLocation | null = row?.location_label != null && row.latitude != null && row.longitude != null && row.time_zone
    ? { label: row.location_label, latitude: row.latitude, longitude: row.longitude, timeZone: row.time_zone }
    : null
  // A value an older or newer server wrote that this one doesn't know reads as its default.
  const formats = v1HouseholdFormatsSchema.safeParse({ locale: row?.locale ?? null, hourCycle: row?.hour_cycle, units: row?.units, weekStart: row?.week_start })
  return {
    version: row?.version ?? 0, location, timeZone: row?.time_zone ?? serverTimeZone(), timeZoneSet: Boolean(row?.time_zone),
    formats: formats.success ? formats.data : v1HouseholdFormatsSchema.parse({}),
  }
}

function scheduleFor(household: V1Household, settings: V1DisplaySettings, now: Date) {
  const { location } = household
  return location
    ? appearanceSchedule({ kind: 'location', latitude: location.latitude, longitude: location.longitude, timeZone: location.timeZone }, now)
    : appearanceSchedule({ kind: 'custom', lightAt: settings.appearance.lightAt, darkAt: settings.appearance.darkAt, timeZone: household.timeZone }, now)
}

async function documentFor(db: PoolClient, displayId: string, row: Awaited<ReturnType<typeof readSettingsRow>>): Promise<V1DisplaySettingsDocument> {
  const household = await readHousehold(db)
  const { rows: [viewport] } = await db.query<{ widthCssPx: number | null; heightCssPx: number | null; reportedAt: Date | null }>(
    `SELECT reported_width AS "widthCssPx", reported_height AS "heightCssPx", viewport_reported_at AS "reportedAt"
     FROM haku_v1.displays WHERE id = $1`, [displayId],
  )
  return {
    version: row.version, settings: row.settings, pinSet: row.pin !== null,
    viewport: viewport?.widthCssPx && viewport.heightCssPx && viewport.reportedAt
      ? { widthCssPx: viewport.widthCssPx, heightCssPx: viewport.heightCssPx, reportedAt: viewport.reportedAt.toISOString() }
      : null,
    schedule: scheduleFor(household, row.settings, new Date()),
  }
}

/** Studio's view of a display's settings, for anyone who can edit the display. */
export async function readDisplaySettings(db: PoolClient, accountId: string, displayId: string) {
  await readDisplay(db, accountId, displayId)
  return documentFor(db, displayId, await readSettingsRow(db, displayId))
}

/** The screen saver widget's active package: a v3 package on a format 3 server, else v2. */
async function activePackage(db: PoolClient, definitionId: string) {
  const { rows: [active] } = await db.query<{ artifact: unknown }>(`
    SELECT version.artifact FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
    WHERE definition.id = $1
  `, [definitionId])
  if (!active) return null
  const v3 = v1StoredV3PackageSchema.safeParse(active.artifact)
  if (v3.success) return isWidget(v3.data) ? { format: 3 as const, manifest: v3.data } : null
  const v2 = v2WidgetPackageSchema.safeParse(active.artifact)
  return v2.success ? { format: 2 as const, manifest: v2.data } : null
}

/**
 * A screen saver shows a Full Page widget with no resource inputs (ADR-030, ADR-031), from the active catalog: a v3
 * widget with a `page` layout (doc 29), or a v2 one with a `full` layout.
 */
async function checkScreenSaver(db: PoolClient, settings: V1DisplaySettings) {
  const widget = settings.screenSaver.widget
  if (!widget) {
    if (settings.screenSaver.enabled) throw invalid('/settings/screenSaver/widget', 'SCREEN_SAVER_WIDGET', 'Choose a Full Page widget for the screen saver.')
    return
  }
  const found = await activePackage(db, widget.definitionId)
  const page = found?.format === 3 ? 'page' : 'full'
  const usable = found && found.manifest.layouts.some(layout => layout.footprint === page) && Object.keys(found.manifest.inputs ?? {}).length === 0
  if (!found || !usable) throw invalid('/settings/screenSaver/widget/definitionId', 'SCREEN_SAVER_WIDGET', 'Choose an installed Full Page widget that needs no resources.')
  // Saved settings fit what the widget declares, as a published widget's do (ADR-035).
  const issues = found.format === 3
    ? validateSettings(found.manifest, widget.settings).map(diagnostic => ({
      path: '/settings/screenSaver/widget/settings' + diagnostic.path.replace(/^\/settings/, ''), code: 'INVALID_WIDGET_SETTING',
      message: 'Use a declared setting with a compatible value.' }))
    : Object.entries(widget.settings).flatMap(([key, value]) => {
      const declaration = Object.hasOwn(found.manifest.settings, key) ? found.manifest.settings[key] : undefined
      return !declaration || v2SettingValueIssue(declaration, value) !== null
        ? [{ path: '/settings/screenSaver/widget/settings/' + key, code: 'INVALID_WIDGET_SETTING', message: 'Use a declared setting with a compatible value.' }]
        : []
    })
  if (issues.length) throw new V1Problem(422, 'INVALID_SETTINGS', 'Unprocessable Content', undefined, { issues })
}

/** The screen saver widget's active package, or null when there's none or it's no longer usable. */
async function screenSaverPackage(db: PoolClient, settings: V1DisplaySettings) {
  const widget = settings.screenSaver.widget
  const found = widget && await activePackage(db, widget.definitionId)
  return widget && found ? { definitionId: widget.definitionId, package: found.manifest } : null
}

function invalid(path: string, code: string, message: string) {
  return new V1Problem(422, 'INVALID_SETTINGS', 'Unprocessable Content', undefined, { issues: [{ path, code, message }] })
}

async function writeSettings(db: PoolClient, displayId: string, expectedVersion: number, settings: V1DisplaySettings, role: V3Role) {
  const current = await readSettingsRow(db, displayId, true)
  if (expectedVersion === maximumSettingsVersion) throw new V1Problem(409, 'SETTINGS_LIMIT', 'Conflict')
  if (expectedVersion !== current.version) throw new V1Problem(409, 'SETTINGS_CHANGED', 'Conflict')
  // Event reactions (HAK-326): only the Owner turns an alarm off, and an alarm is never a rotate. A paired display acts
  // as an Editor. Only reactions that change are checked, so other settings still save beside an Owner's choice.
  for (const [kind, reaction] of Object.entries(settings.reactions)) {
    if (!reaction || current.settings.reactions[kind as keyof typeof current.settings.reactions] === reaction) continue
    const issue = reactionChangeIssue(kind, reaction, role)
    if (issue) throw issue.code === 'OWNER_ONLY' ? new V1Problem(403, 'OWNER_REQUIRED', 'Forbidden') : invalid(`/settings/reactions/${kind}`, issue.code, issue.message)
  }
  await checkScreenSaver(db, settings)
  const background = settings.background
  if (background?.type === 'image' && (await missingImages(db, [background.imageId])).length) {
    throw invalid('/settings/background/imageId', 'IMAGE_MISSING', 'Choose a background image that is still in the library.')
  }
  const { rowCount } = await db.query(`
    INSERT INTO haku_v1.display_settings (display_id, version, settings) VALUES ($1, 1, $3)
    ON CONFLICT (display_id) DO UPDATE SET version = display_settings.version + 1, settings = EXCLUDED.settings
    WHERE display_settings.version = $2
  `, [displayId, expectedVersion, settings])
  if (!rowCount) throw new V1Problem(409, 'SETTINGS_CHANGED', 'Conflict')
  return readSettingsRow(db, displayId)
}

export async function saveDisplaySettings(db: PoolClient, accountId: string, displayId: string, expectedVersion: number, settings: V1DisplaySettings) {
  await readDisplay(db, accountId, displayId)
  const { rows: [installation] } = await db.query<{ owner: boolean }>(
    'SELECT owner_user_id = $1 AS owner FROM haku_v1.installation WHERE singleton', [accountId])
  return documentFor(db, displayId, await writeSettings(db, displayId, expectedVersion, settings, installation?.owner ? 'owner' : 'editor'))
}

/** Set or clear the settings PIN. Only the Owner calls this (ADR-029). */
export async function setSettingsPin(db: PoolClient, accountId: string, displayId: string, pin: string | null) {
  await readDisplay(db, accountId, displayId)
  const current = await readSettingsRow(db, displayId, true)
  if (current.version === maximumSettingsVersion) throw new V1Problem(409, 'SETTINGS_LIMIT', 'Conflict')
  const salt = pin === null ? null : randomBytes(16)
  const hash = pin === null || !salt ? null : await derive(pin, salt, pinIterations, 32, 'sha256')
  await db.query(`
    INSERT INTO haku_v1.display_settings (display_id, version, settings, pin_salt, pin_hash, pin_iterations) VALUES ($1, 1, $2, $3, $4, $5)
    ON CONFLICT (display_id) DO UPDATE SET version = display_settings.version + 1,
      pin_salt = EXCLUDED.pin_salt, pin_hash = EXCLUDED.pin_hash, pin_iterations = EXCLUDED.pin_iterations
  `, [displayId, current.settings, salt, hash, pin === null ? null : pinIterations])
  return documentFor(db, displayId, await readSettingsRow(db, displayId))
}

/** Checks a PIN against a stored verifier; used by tests and kept beside the derivation it mirrors. */
export async function pinMatches(pin: string, verifier: { salt: string; hash: string; iterations: number }) {
  const hash = await derive(pin, Buffer.from(verifier.salt, 'base64url'), verifier.iterations, 32, 'sha256')
  return timingSafeEqual(hash, Buffer.from(verifier.hash, 'base64url'))
}

/** A paired display's view: settings, the cached PIN verifier and its appearance schedule. */
export async function readRuntimeSettings(db: PoolClient, displayId: string): Promise<V1RuntimeSettings> {
  const row = await readSettingsRow(db, displayId)
  const household = await readHousehold(db)
  return {
    version: row.version, householdVersion: household.version, settings: row.settings, pin: row.pin,
    schedule: scheduleFor(household, row.settings, new Date()),
    screenSaver: await screenSaverPackage(db, row.settings),
    household: {
      timeZone: household.timeZone, formats: household.formats,
      ...(household.location ? { sun: sunTable(household.location.latitude, household.location.longitude, household.location.timeZone, new Date()) } : {}),
    },
  }
}

export async function saveRuntimeSettings(db: PoolClient, displayId: string, expectedVersion: number, settings: V1DisplaySettings) {
  await writeSettings(db, displayId, expectedVersion, settings, 'editor')
  return readRuntimeSettings(db, displayId)
}

/**
 * Settings a display kept in browser storage before ADR-030. They're taken only while the display has never had
 * settings saved, so a newer choice made in Studio is never overwritten by an old browser.
 */
export async function importLocalSettings(db: PoolClient, displayId: string, local: Partial<Pick<V1DisplaySettings, 'brightness' | 'orientation' | 'idleReturnSeconds'>> & { fill?: unknown }) {
  const current = await readSettingsRow(db, displayId, true)
  const imported = current.version === 0 && Object.keys(local).length > 0
  if (imported) {
    const brightness = local.brightness === undefined ? undefined : Math.round(local.brightness / 5) * 5
    // Parsing drops values for retired settings, such as Fill screen.
    const settings = v1DisplaySettingsSchema.parse({ ...current.settings, ...local, ...(brightness === undefined ? {} : { brightness }) })
    await db.query(`INSERT INTO haku_v1.display_settings (display_id, version, settings) VALUES ($1, 1, $2) ON CONFLICT (display_id) DO NOTHING`,
      [displayId, settings])
  }
  return { imported, settings: await readRuntimeSettings(db, displayId) }
}

export async function reportViewport(db: PoolClient, displayId: string, viewport: { widthCssPx: number; heightCssPx: number }) {
  await db.query(`
    UPDATE haku_v1.displays SET reported_width = $2, reported_height = $3, viewport_reported_at = statement_timestamp()
    WHERE id = $1 AND (reported_width IS DISTINCT FROM $2 OR reported_height IS DISTINCT FROM $3
      OR viewport_reported_at < statement_timestamp() - interval '1 hour')
  `, [displayId, viewport.widthCssPx, viewport.heightCssPx])
}

/** Setting a location sets the household time zone with it; clearing it keeps the time zone (ADR-040). */
export async function saveHouseholdLocation(db: PoolClient, location: V1HouseholdLocation | null) {
  await db.query(`
    UPDATE haku_v1.household_settings SET version = version + 1,
      location_label = $1, latitude = $2, longitude = $3, time_zone = COALESCE($4, time_zone)
    WHERE singleton
  `, [location?.label ?? null, location?.latitude ?? null, location?.longitude ?? null, location?.timeZone ?? null])
  return readHousehold(db)
}

/** A time zone on its own. null goes back to the server's zone, which a household with a location can't do. */
export async function saveHouseholdTimeZone(db: PoolClient, timeZone: string | null) {
  const { rowCount } = await db.query(`
    UPDATE haku_v1.household_settings SET version = version + 1, time_zone = $1
    WHERE singleton AND ($1::text IS NOT NULL OR location_label IS NULL)
  `, [timeZone])
  if (!rowCount) throw new V1Problem(409, 'LOCATION_NEEDS_TIME_ZONE', 'Conflict')
  return readHousehold(db)
}

export async function saveHouseholdFormats(db: PoolClient, formats: V1HouseholdFormats) {
  await db.query(`
    UPDATE haku_v1.household_settings SET version = version + 1, locale = $1, hour_cycle = $2, units = $3, week_start = $4
    WHERE singleton
  `, [formats.locale === null ? null : Intl.getCanonicalLocales(formats.locale)[0], formats.hourCycle, formats.units, formats.weekStart])
  return readHousehold(db)
}

/** The settings and household versions a display stream compares to decide whether to send a settings frame. */
export async function readSettingsVersions(db: Pick<PoolClient, 'query'>, displayId: string) {
  const { rows: [row] } = await db.query<{ version: number; householdVersion: number }>(`
    SELECT COALESCE((SELECT version FROM haku_v1.display_settings WHERE display_id = $1), 0) AS version,
      (SELECT version FROM haku_v1.household_settings WHERE singleton) AS "householdVersion"
  `, [displayId])
  return { version: row?.version ?? 0, householdVersion: row?.householdVersion ?? 0 }
}
