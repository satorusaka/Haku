import { refreshHouseholdFollowersLater } from '../displays/household-followers.ts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import { displayReport, spacePictureRoute, type PictureRoute } from '../runtime/pictures.ts'
import { managedIntegrationSql, servesPicturesSql } from '../integrations/providers.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { convertReport, readHouseholdUnits } from '../runtime/units.ts'
import { v2StandardCapabilities } from '@haku/contracts'
import type { V1HouseholdFormats, V2CapabilityRegistry } from '@haku/contracts'
import type { CalendarColor } from '@haku/contracts/widgets'
import { requireSpaceAccess } from './store.ts'

type ResourceSummary = {
  id: string
  integrationId: string
  label: string
  capabilities: string[]
  allowDeviceControl: boolean
  availability: 'ready' | 'stale' | 'unavailable' | 'retired'
}

type ResourceRow = Omit<ResourceSummary, 'availability'> & {
  color: CalendarColor | null; automaticColor: CalendarColor | null; colorChosen: boolean
  servesPictures: boolean; partOf: string | null; order: number | null; retired: boolean; enabled: boolean; resourceEnabled: boolean; connected: boolean; generation: string | null
}
type CatalogRow = ResourceRow & { key: string; disabledAt: Date | null; publishedWidgetCount: number }
type AvailableRow = ResourceRow & { integrationName: string; icon: string | null; requestedIcon: string | null; deviceClass: string | null; isDefault: boolean | null }
export type ResourceFilter = { q?: string; capability?: string; values?: boolean }

/**
 * The colour a calendar shows in every widget (HAK-371): the Owner's choice, else its provider's, else the one it was
 * given when it first offered calendar ranges. NULL for anything that isn't a calendar.
 */
export const calendarColor = `CASE WHEN 'calendar.range.v1' = ANY(resource.capabilities)
  THEN COALESCE(resource.color, resource.reported_color, resource.auto_color) END`

const resourceSummary = `resource.id, resource.integration_id AS "integrationId",
  ${servesPicturesSql} AS "servesPictures", resource.label, resource.capabilities,
  integration.write_policy_id IS NOT NULL AS "allowDeviceControl",
  resource.retired_at IS NOT NULL AS retired, integration.enabled, resource.enablement_id IS NOT NULL AS "resourceEnabled",
  integration.status = 'ready' AS connected, integration.connection_generation AS generation,
  (SELECT device.id FROM haku_v1.resources AS device WHERE device.integration_id = resource.integration_id
    AND device.external_key = resource.part_of AND device.retired_at IS NULL) AS "partOf",
  (to_jsonb(resource) ->> 'catalog_order')::integer AS "order",
  ${calendarColor} AS color, COALESCE(resource.reported_color, resource.auto_color) AS "automaticColor",
  resource.color IS NOT NULL AS "colorChosen"`

/** Widgets on active, published revisions that bind the resource. */
const publishedWidgetCount = `(
  SELECT count(DISTINCT (binding.display_id, binding.instance_id))::integer
  FROM haku_v1.display_revision_bindings AS binding
  JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
  WHERE binding.resource_id = resource.id AND NOT display.archived
) AS "publishedWidgetCount"`

function presentResource<Row extends ResourceRow>({ retired, enabled, resourceEnabled, connected, generation, partOf, order, servesPictures, color, automaticColor, colorChosen, ...resource }: Row, observations?: ObservationCache, withValues = false, units: V1HouseholdFormats['units'] = 'auto', pictureRoute?: PictureRoute, contracts: V2CapabilityRegistry = v2StandardCapabilities) {
  let availability: ResourceSummary['availability'] = retired ? 'retired' : 'unavailable'
  const values: Record<string, unknown> = {}
  if (observations && enabled && resourceEnabled && !retired) {
    // Nothing is wrong with a resource the provider only leaves out because nothing uses it (HAK-564).
    if (connected && observations.idle(resource.integrationId, generation, resource.id)) availability = 'ready'
    for (const capability of resource.capabilities) {
      const value = observations.read(resource.integrationId, generation, resource.id, capability, connected)
      if (value.availability === 'ready') availability = 'ready'
      else if (value.availability === 'stale' && availability !== 'ready') availability = 'stale'
      if (withValues && value.availability !== 'unavailable') values[capability] = studioValue(contracts[capability], convertReport(capability, value.value, units), resource.id, servesPictures, pictureRoute)
    }
  }
  // A part names its device's resource while the catalog lists the device (ADR-036).
  // A calendar says its colour, the colour it has when the Owner picks none, and whether they picked one (HAK-371).
  const colors = color ? { color, automaticColor: automaticColor ?? color, colorChosen } : {}
  return { ...resource, availability, ...(partOf ? { partOf } : {}), ...(order != null ? { order } : {}), ...colors, ...(withValues ? { values } : {}) }
}

/**
 * A report as Studio's editor preview shows it. A picture is the provider's own reference, so the preview gets
 * the Space's picture route instead, which the server resolves through the connection as it does for displays.
 */
function studioValue(contract: V2CapabilityRegistry[string] | undefined, value: unknown, resourceId: string, servesPictures: boolean, pictureRoute?: PictureRoute) {
  return displayReport(contract?.report, value, resourceId, servesPictures && pictureRoute !== undefined, pictureRoute)
}

function likePattern(text: string) {
  return '%' + text.replace(/[\\%_]/g, character => '\\' + character) + '%'
}

/** The Owner's view of one integration's catalog, including disabled resources. */
export async function listIntegrationResources(db: PoolClient, integrationId: string, after: string | null, limit: number, observations?: ObservationCache) {
  const integration = await db.query(`SELECT 1 FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managedIntegrationSql()}`, [integrationId])
  if (!integration.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await db.query<CatalogRow>(`
    SELECT ${resourceSummary}, resource.external_key AS key, resource.disabled_at AS "disabledAt", ${publishedWidgetCount}
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE resource.integration_id = $1 AND ($2::uuid IS NULL OR resource.id > $2)
    ORDER BY resource.id LIMIT $3
  `, [integrationId, after, limit])
  return rows.map(row => ({ ...presentResource(row, observations), enabled: row.resourceEnabled }))
}

/** The contracts of the capabilities these resources offer, read only when one isn't standard. */
const contractsOf = async (db: Pick<PoolClient, 'query'>, rows: Pick<ResourceRow, 'capabilities'>[]) =>
  rows.every(row => row.capabilities.every(name => Object.hasOwn(v2StandardCapabilities, name))) ? v2StandardCapabilities : await readCapabilityRegistry(db)

/** Every enabled resource from an enabled integration, for anyone who can edit displays in the Space. */
export async function listSpaceResources(
  db: PoolClient, accountId: string, spaceId: string, after: string | null, limit: number,
  filter: ResourceFilter = {}, observations?: ObservationCache,
) {
  await requireSpaceAccess(db, accountId, spaceId)
  const { rows } = await db.query<AvailableRow>(`
    SELECT ${resourceSummary}, integration.name AS "integrationName", resource.icon, resource.requested_icon AS "requestedIcon",
      to_jsonb(resource) ->> 'device_class' AS "deviceClass", (to_jsonb(resource) ->> 'is_default')::boolean AS "isDefault"
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.enabled AND integration.retired_at IS NULL
    WHERE resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
      AND ($1::uuid IS NULL OR resource.id > $1)
      AND ($3::text IS NULL OR $3 = ANY(resource.capabilities))
      AND ($4::text IS NULL OR resource.label ILIKE $4 OR integration.name ILIKE $4)
    ORDER BY resource.id LIMIT $2
  `, [after, limit, filter.capability ?? null, filter.q ? likePattern(filter.q) : null])
  // Studio's previews show values in the household's Units, as displays do (ADR-040).
  const units = filter.values ? await readHouseholdUnits(db) : 'auto'
  const contracts = filter.values ? await contractsOf(db, rows) : undefined
  // requestedIcon is sent only when the integration asked for an icon Haku can't draw (HAK-305).
  // deviceClass is sent when the provider gave one (HAK-491), default when it marked the resource (HAK-665).
  return rows.map(({ requestedIcon, deviceClass, isDefault, ...row }) => ({
    ...presentResource(row, observations, filter.values, units, spacePictureRoute(spaceId), contracts), ...(requestedIcon ? { requestedIcon } : {}),
    ...(deviceClass ? { deviceClass } : {}), ...(isDefault ? { default: true } : {}),
  }))
}

/**
 * The latest reports of some resources as a Space's editor preview shows them, for Studio's live values (HAK-426).
 * The caller has checked the Space. Resources a Space can't pick from (disabled, retired) are left out.
 */
export async function readSpaceResourceValues(
  db: Pick<PoolClient, 'query'>, spaceId: string, resourceIds: string[], observations: ObservationCache,
) {
  if (!resourceIds.length) return []
  const { rows } = await db.query<ResourceRow>(`
    SELECT ${resourceSummary}
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.enabled AND integration.retired_at IS NULL
    WHERE resource.id = ANY($1::uuid[]) AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
    ORDER BY resource.id
  `, [resourceIds])
  const units = await readHouseholdUnits(db)
  const contracts = await contractsOf(db, rows)
  return rows.map(row => {
    const { id, availability, values } = presentResource(row, observations, true, units, spacePictureRoute(spaceId), contracts)
    return { id, availability, values: values ?? {} }
  })
}

/** Enables or disables a resource for the whole server. Re-enabling issues a new enablement ID. */
export async function setResourceEnabled(db: PoolClient, integrationId: string, resourceId: string, enabled: boolean) {
  // Command intake and publication hold the integration row, so this waits for them and they see the result.
  const integration = await db.query(
    `SELECT 1 FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managedIntegrationSql()} FOR UPDATE`, [integrationId],
  )
  if (!integration.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows: [current] } = await db.query<{ enabled: boolean; retired: boolean }>(`
    SELECT enablement_id IS NOT NULL AS enabled, retired_at IS NOT NULL AS retired
    FROM haku_v1.resources WHERE id = $1 AND integration_id = $2 FOR UPDATE
  `, [resourceId, integrationId])
  if (!current) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (current.retired) throw new V1Problem(409, 'RESOURCE_RETIRED', 'Conflict')
  if (current.enabled !== enabled) {
    await db.query(`
      UPDATE haku_v1.resources
      SET enablement_id = CASE WHEN $2 THEN gen_random_uuid() ELSE NULL END,
        disabled_at = CASE WHEN $2 THEN NULL ELSE statement_timestamp() END
      WHERE id = $1
    `, [resourceId, enabled])
    // The household's defaults leave out a disabled resource (P-HAK-17).
    refreshHouseholdFollowersLater(db)
  }
  return { changed: current.enabled !== enabled }
}

/**
 * Sets a calendar's colour for every widget that shows it (HAK-371), or with null leaves it automatic: its provider's
 * colour, else the one it was given. Only calendars have one.
 */
export async function setResourceColor(db: PoolClient, integrationId: string, resourceId: string, color: CalendarColor | null) {
  const { rows: [current] } = await db.query<{ calendar: boolean; retired: boolean; color: CalendarColor | null }>(`
    SELECT 'calendar.range.v1' = ANY(resource.capabilities) AS calendar, resource.retired_at IS NOT NULL AS retired, resource.color
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE resource.id = $1 AND resource.integration_id = $2 FOR UPDATE OF resource
  `, [resourceId, integrationId])
  if (!current) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (current.retired) throw new V1Problem(409, 'RESOURCE_RETIRED', 'Conflict')
  if (!current.calendar) throw new V1Problem(409, 'NOT_A_CALENDAR', 'Only calendars have a colour.')
  if (current.color !== color) await db.query('UPDATE haku_v1.resources SET color = $2 WHERE id = $1', [resourceId, color])
  const { rows: [after] } = await db.query<{ color: CalendarColor; automaticColor: CalendarColor; colorChosen: boolean }>(`
    SELECT ${calendarColor} AS color, COALESCE(resource.reported_color, resource.auto_color) AS "automaticColor",
      resource.color IS NOT NULL AS "colorChosen"
    FROM haku_v1.resources AS resource WHERE resource.id = $1
  `, [resourceId])
  return { changed: current.color !== color, id: resourceId, ...after! }
}
