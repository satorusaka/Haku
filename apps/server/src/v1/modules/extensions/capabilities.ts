import { createHash } from 'node:crypto'
import { v2StandardCapabilities } from '@haku/contracts'
import type { FieldIssue, V2CapabilityDefinition, V2CapabilityRegistry } from '@haku/contracts'
import { standardRegistry, validateManifest } from '@haku/contracts/v3'
import type { V3Manifest } from '@haku/contracts/v3'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

/** JSON with sorted object keys, so the same schema always has the same digest. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const fields = value as Record<string, unknown>
    return '{' + Object.keys(fields).sort().filter(key => fields[key] !== undefined)
      .map(key => JSON.stringify(key) + ':' + canonical(fields[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

export function capabilityDigest(definition: V2CapabilityDefinition) {
  return createHash('sha256').update(canonical(definition)).digest('hex')
}

/** The definitions of every installed extension's active release, without the standard capabilities. */
async function activeDefinitions(db: Pool | PoolClient) {
  const { rows } = await db.query<{ definition: V2CapabilityDefinition }>(`
    SELECT definition FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    CROSS JOIN LATERAL jsonb_array_elements(release.capabilities) AS definition
  `)
  return rows.map(row => row.definition)
}

/** The capabilities installed extensions define, by name, without any that reuse a standard name. */
export async function readExtensionCapabilities(db: Pool | PoolClient): Promise<V2CapabilityDefinition[]> {
  return (await activeDefinitions(db)).filter(({ name }) => !Object.hasOwn(v2StandardCapabilities, name))
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
}

/** Standard capabilities plus those the installed extensions define. A standard name always keeps its standard contract. */
export async function readCapabilityRegistry(db: Pool | PoolClient): Promise<V2CapabilityRegistry> {
  const definitions = (await activeDefinitions(db)).map(({ name, ...contract }) => [name, contract] as const)
  return { ...Object.fromEntries(definitions), ...v2StandardCapabilities }
}

const capabilityIssue = (name: string, code: string, message: string): FieldIssue => ({ path: '/capabilities/' + name, code, message })

/**
 * Records the capabilities a release defines. A name belongs to the extension that first installed it, even after a
 * later release drops it. The extension may change the schema unless a widget from elsewhere reads it. Callers hold
 * the extension lock.
 */
export async function registerCapabilities(db: PoolClient, extensionId: string, definitions: V2CapabilityDefinition[]) {
  for (const definition of definitions) {
    const digest = capabilityDigest(definition)
    const { rows: [known] } = await db.query<{ extensionId: string; digest: string }>(`
      SELECT extension_id AS "extensionId", schema_digest AS digest FROM haku_v1.extension_capabilities WHERE name = $1
    `, [definition.name])
    if (known && known.extensionId !== extensionId) {
      throw new V1Problem(409, 'EXTENSION_CAPABILITY_CONFLICT', 'Conflict', undefined, {
        issues: [capabilityIssue(definition.name, 'EXTENSION_CAPABILITY_CONFLICT', 'Another extension defines this capability.')],
      })
    }
    if (known && known.digest !== digest) {
      // The extension may change its own capability: its widgets are republished with the release and its connections
      // reconnect. A widget from outside the extension that reads the capability keeps the old schema, so that refuses.
      const { rows: [outside] } = await db.query<{ key: string }>(`
        SELECT definition.key FROM haku_v1.widget_definitions AS definition
        JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
        WHERE NOT definition.retired AND definition.extension_id IS DISTINCT FROM $2
          AND EXISTS (SELECT 1 FROM jsonb_each(version.artifact -> 'inputs') AS input WHERE input.value ->> 'capability' = $1)
        ORDER BY definition.key LIMIT 1
      `, [definition.name, extensionId])
      if (outside) {
        throw new V1Problem(409, 'EXTENSION_CAPABILITY_CHANGED', 'Conflict', undefined, {
          issues: [capabilityIssue(definition.name, 'EXTENSION_CAPABILITY_CHANGED', `${outside.key} reads this capability. Give a changed schema a new version, such as .v2.`)],
        })
      }
      await db.query('UPDATE haku_v1.extension_capabilities SET schema_digest = $2 WHERE name = $1', [definition.name, digest])
    }
    if (!known) {
      await db.query(`
        INSERT INTO haku_v1.extension_capabilities (name, extension_id, schema_digest) VALUES ($1, $2, $3)
      `, [definition.name, extensionId, digest])
    }
  }
}

/** Checks an extension's widgets against the capabilities installed once its release is active. */
export function checkWidgetCapabilities(widgets: V3Manifest[], registry: V2CapabilityRegistry) {
  const issues: FieldIssue[] = []
  for (const widget of widgets) {
    for (const diagnostic of validateManifest(widget, { ...registry, ...standardRegistry })) {
      if (diagnostic.severity === 'error' && issues.length < 100) {
        issues.push({ path: ('/widgets/' + widget.key + diagnostic.path).slice(0, 512), code: diagnostic.code, message: diagnostic.hint.slice(0, 512) })
      }
    }
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_EXTENSION_ARTIFACT', 'Unprocessable Content', undefined, { issues })
}

const declares = `EXISTS (
  SELECT 1 FROM jsonb_each(version.artifact -> 'inputs') AS input WHERE input.value ->> 'capability' = ANY($1::text[])
)`

/**
 * Refuses a change that would leave an active widget version, or a display's published widget, using a capability
 * that is no longer installed. Run it after the change, inside its transaction.
 */
export async function requireCapabilitiesUnused(db: PoolClient, removed: string[]) {
  if (!removed.length) return
  const { rows: displays } = await db.query<{ id: string }>(`
    SELECT DISTINCT display.id FROM haku_v1.displays AS display
    JOIN haku_v1.display_revision_widgets AS widget ON widget.display_id = display.id AND widget.revision_id = display.active_revision_id
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE NOT display.archived AND ${declares} ORDER BY display.id LIMIT 500
  `, [removed])
  const { rows: widgets } = await db.query<{ key: string; capabilities: string[] }>(`
    SELECT definition.key, array(
      SELECT DISTINCT input.value ->> 'capability' FROM jsonb_each(version.artifact -> 'inputs') AS input
      WHERE input.value ->> 'capability' = ANY($1::text[]) ORDER BY 1
    ) AS capabilities
    FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
    WHERE NOT definition.retired AND ${declares} ORDER BY definition.key LIMIT 100
  `, [removed])
  if (!displays.length && !widgets.length) return
  const issues = widgets.flatMap(widget => widget.capabilities.map(name => ({
    path: '/widgets/' + widget.key, code: 'EXTENSION_CAPABILITY_IN_USE', message: `This widget uses ${name}.`,
  }))).slice(0, 100)
  throw new V1Problem(409, 'EXTENSION_CAPABILITY_IN_USE', 'Conflict', undefined, { affectedDisplayIds: displays.map(row => row.id), issues })
}

/**
 * The capabilities a connection may serve: the standard ones, plus those its linked extension's active release
 * defines. Only such a connection can supply resources for an extension's capabilities.
 */
export async function connectionCapabilities(db: Pool | PoolClient, extensionId: string | null): Promise<V2CapabilityRegistry> {
  if (!extensionId) return standardRegistry
  const { rows } = await db.query<{ definition: V2CapabilityDefinition }>(`
    SELECT definition FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    CROSS JOIN LATERAL jsonb_array_elements(release.capabilities) AS definition
    WHERE extension.id = $1
  `, [extensionId])
  const own = rows.map(({ definition: { name, ...contract } }) => [name, contract] as const)
  return { ...Object.fromEntries(own), ...standardRegistry }
}
