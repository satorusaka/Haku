import { v2StandardCapabilities } from '@haku/contracts'
import type { FieldIssue, V2CapabilityDefinition, V2CapabilityRegistry } from '@haku/contracts'
import { providerRegistry, standardRegistry, validateManifest } from '@haku/contracts/widgets'
import type { WidgetManifest } from '@haku/contracts/widgets'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

/** JSON with sorted object keys, so the same schema always reads the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const fields = value as Record<string, unknown>
    return '{' + Object.keys(fields).sort().filter(key => fields[key] !== undefined)
      .map(key => JSON.stringify(key) + ':' + canonical(fields[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

/** The names two releases both define with different schemas. */
export function changedCapabilities(before: V2CapabilityDefinition[], after: V2CapabilityDefinition[]) {
  const known = new Map(before.map(definition => [definition.name, canonical(definition)]))
  return after.filter(definition => known.has(definition.name) && known.get(definition.name) !== canonical(definition)).map(({ name }) => name)
}

/** The definitions of every installed extension's active release, without the standard capabilities. */
async function activeDefinitions(db: Pick<PoolClient, 'query'>) {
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
export async function readCapabilityRegistry(db: Pick<PoolClient, 'query'>): Promise<V2CapabilityRegistry> {
  const definitions = (await activeDefinitions(db)).map(({ name, ...contract }) => [name, contract] as const)
  return { ...Object.fromEntries(definitions), ...v2StandardCapabilities }
}

const capabilityIssue = (name: string, code: string, message: string): FieldIssue => ({ path: '/capabilities/' + name, code, message })

/**
 * Records the capabilities a release defines. A name belongs to the extension that first installed it, even after a
 * later release drops it. Its schema may change with the release, as the extension's widgets and code switch together
 * (HAK-659). A name only test builds have had (HAK-600) is marked until a published release brings it. Callers hold
 * the extension lock.
 */
export async function registerCapabilities(db: PoolClient, extensionId: string, definitions: V2CapabilityDefinition[], test = false) {
  for (const { name } of definitions) {
    const { rows: [known] } = await db.query<{ extensionId: string }>(`
      INSERT INTO haku_v1.extension_capabilities (name, extension_id, test) VALUES ($1, $2, $3)
      ON CONFLICT (name) DO UPDATE SET test = haku_v1.extension_capabilities.test AND EXCLUDED.test
      RETURNING extension_id AS "extensionId"
    `, [name, extensionId, test])
    if (known!.extensionId !== extensionId) {
      throw new V1Problem(409, 'EXTENSION_CAPABILITY_CONFLICT', 'Conflict', undefined, {
        issues: [capabilityIssue(name, 'EXTENSION_CAPABILITY_CONFLICT', 'Another extension defines this capability.')],
      })
    }
  }
}

/** Forgets the names only earlier test builds had, once the extension's active release doesn't define them. */
export async function dropTestCapabilities(db: PoolClient, extensionId: string, kept: V2CapabilityDefinition[]) {
  await db.query('DELETE FROM haku_v1.extension_capabilities WHERE extension_id = $1 AND test AND name <> ALL($2::text[])',
    [extensionId, kept.map(definition => definition.name)])
}

/** Checks an extension's widgets against the capabilities installed once its release is active. */
export function checkWidgetCapabilities(widgets: WidgetManifest[], registry: V2CapabilityRegistry) {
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
 * Refuses a release whose changed schemas a widget from elsewhere can't read: one imported in Studio, which doesn't
 * change with the extension. Run it after the change, inside its transaction.
 */
export async function requireReadableCapabilities(db: PoolClient, extensionId: string, changed: string[]) {
  if (!changed.length) return
  const { rows } = await db.query<{ key: string; package: WidgetManifest }>(`
    SELECT definition.key, version.artifact AS package FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id
    WHERE definition.extension_id IS DISTINCT FROM $2 AND NOT definition.retired AND ${declares} AND (
      version.id = definition.active_version_id OR EXISTS (
        SELECT FROM haku_v1.display_revision_widgets AS widget
        JOIN haku_v1.displays AS display ON display.id = widget.display_id AND display.active_revision_id = widget.revision_id
        WHERE widget.version_id = version.id AND NOT display.archived
      )
    ) ORDER BY definition.key
  `, [changed, extensionId])
  const registry = { ...await readCapabilityRegistry(db), ...standardRegistry }
  const broken = rows.filter(row => validateManifest(row.package, registry).some(diagnostic => diagnostic.severity === 'error'))
  if (!broken.length) return
  throw new V1Problem(409, 'EXTENSION_CAPABILITY_IN_USE', 'Conflict', undefined, {
    issues: [...new Set(broken.map(row => row.key))].slice(0, 100).map(key => ({
      path: '/widgets/' + key, code: 'EXTENSION_CAPABILITY_IN_USE', message: 'This widget reads a capability in a way the release no longer allows.',
    })),
  })
}

/**
 * The capabilities a connection may serve: the standard ones but Haku's own, plus those its linked extension's active release
 * defines. Only such a connection can supply resources for an extension's capabilities.
 */
export async function connectionCapabilities(db: Pool | PoolClient, extensionId: string | null): Promise<V2CapabilityRegistry> {
  if (!extensionId) return providerRegistry
  const { rows } = await db.query<{ definition: V2CapabilityDefinition }>(`
    SELECT definition FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    CROSS JOIN LATERAL jsonb_array_elements(release.capabilities) AS definition
    WHERE extension.id = $1
  `, [extensionId])
  const own = rows.map(({ definition: { name, ...contract } }) => [name, contract] as const)
  return { ...Object.fromEntries(own), ...providerRegistry }
}
