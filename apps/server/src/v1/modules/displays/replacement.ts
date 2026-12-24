import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  householdDefaultCapabilities, v1BoundResourceIds, v1ConfigurationSchema, withoutBuiltInCovers,
  type V1Binding, type V1Configuration, type V1HouseholdDefaults, type V1IntegrationReplacement, type V1IntegrationReplacementPlan,
} from '@haku/contracts'
import { standardRegistry, type WidgetManifest } from '@haku/contracts/widgets'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { managedIntegrationSql } from '../integrations/providers.ts'
import { recordAudit, type AuditActor } from '../operations/audit.ts'
import { displaysShowingPhotosSql } from '../photos/playlists.ts'
import { lockSpace } from '../spaces/store.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { readHouseholdDefaults, saveHouseholdDefaults } from './household-defaults.ts'
import { refreshHouseholdFollowers } from './household-followers.ts'
import { appendRevision, maximumDraftVersion } from './publications.ts'
import { matchResources } from './replacement-match.ts'
import { prepareRevisionBindings } from './revision-bindings.ts'

// Replace one connection with another across displays (HAK-518). The Owner sees every resource of the old connection
// that displays, drafts or the household's defaults use, with a suggested one of the new connection; replacing swaps
// them in the published revision and in the draft, so publishing the draft later doesn't bring the old one back.

type Queryable = Pick<PoolClient, 'query'>
type Inputs = Record<string, { capability: string }>
type InputsOf = (definitionId: string) => Inputs | undefined
/** Which resource takes the place of which. */
export type Swaps = ReadonlyMap<string, string>

type Bound = { instanceId: string; resourceId: string; capability: string | undefined }

/** Every resource a configuration names, with the widget and the capability it is used for. Household inputs name none. */
function boundResources(configuration: V1Configuration, inputsOf: InputsOf): Bound[] {
  const found: Bound[] = []
  const collect = (instanceId: string, definitionId: string, bindings: Record<string, V1Binding>) => {
    const inputs = inputsOf(definitionId)
    for (const [key, binding] of Object.entries(bindings)) {
      const capability = inputs && Object.hasOwn(inputs, key) ? inputs[key]!.capability : undefined
      for (const resourceId of v1BoundResourceIds(binding)) found.push({ instanceId, resourceId, capability })
    }
  }
  for (const page of configuration.pages) {
    for (const widget of page.widgets) {
      collect(widget.id, widget.definitionId, widget.bindings)
      // A complication belongs to its Full Page widget, so it counts as that widget.
      for (const item of Object.values(widget.complications ?? {})) collect(widget.id, item.definitionId, item.bindings)
    }
  }
  return found
}

/** The configuration with the swaps made, or the same object when it uses none of them. */
export function swapResources(configuration: V1Configuration, swaps: Swaps): { configuration: V1Configuration; widgetIds: string[] } {
  const widgetIds: string[] = []
  const swapBindings = (bindings: Record<string, V1Binding>) => {
    let changed = false
    const next = Object.fromEntries(Object.entries(bindings).map(([key, binding]): [string, V1Binding] => {
      if (!v1BoundResourceIds(binding).some(id => swaps.has(id))) return [key, binding]
      changed = true
      // Two old resources may become one, which a list holds once.
      return [key, Array.isArray(binding) ? [...new Set(binding.map(id => swaps.get(id) ?? id))] : swaps.get(binding!)!]
    }))
    return changed ? next : bindings
  }
  const pages = configuration.pages.map(page => ({
    ...page,
    widgets: page.widgets.map(widget => {
      const bindings = swapBindings(widget.bindings)
      let changed = bindings !== widget.bindings
      const complications = widget.complications && Object.fromEntries(Object.entries(widget.complications).map(([slot, item]) => {
        const swapped = swapBindings(item.bindings)
        if (swapped !== item.bindings) changed = true
        return [slot, { ...item, bindings: swapped }]
      }))
      if (!changed) return widget
      widgetIds.push(widget.id)
      // The Owner's names and colours for a list's entries stay with the entry's new resource.
      const inputEntries = widget.inputEntries && Object.fromEntries(Object.entries(widget.inputEntries).map(([key, entries]) =>
        [key, Object.fromEntries(Object.entries(entries).map(([id, entry]) => [swaps.get(id) ?? id, entry]))]))
      return { ...widget, bindings, ...(complications ? { complications } : {}), ...(inputEntries ? { inputEntries } : {}) }
    }),
  }))
  return widgetIds.length ? { configuration: { ...configuration, pages }, widgetIds } : { configuration, widgetIds }
}

export type StoredDisplay = {
  id: string; name: string; activeRevisionId: string | null; draftVersion: number
  published: V1Configuration | null; draft: V1Configuration | null
}

export async function readDisplays(db: Queryable, lock = false): Promise<StoredDisplay[]> {
  const { rows } = await db.query<{ id: string; name: string; activeRevisionId: string | null; draftVersion: number; published: unknown; draft: unknown }>(`
    SELECT display.id, display.name, display.active_revision_id AS "activeRevisionId", draft.version AS "draftVersion",
      revision.document AS published, draft.document AS draft
    FROM haku_v1.displays AS display
    JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
    JOIN haku_v1.display_drafts AS draft ON draft.display_id = display.id
    LEFT JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    WHERE NOT display.archived ORDER BY display.id ${lock ? 'FOR UPDATE OF display, draft' : ''}
  `)
  const parse = (document: unknown) => v1ConfigurationSchema.safeParse(document).data ?? null
  return rows.map(row => ({ ...row, published: row.published ? parse(row.published) : null, draft: parse(row.draft) }))
}

/** Each definition's inputs: the versions a revision pins, over the active versions a draft would publish with. */
async function readInputs(db: Queryable): Promise<InputsOf> {
  const { rows } = await db.query<{ id: string; inputs: Inputs | null }>(`
    SELECT definition.id, version.artifact -> 'inputs' AS inputs FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
  `)
  const active = new Map(rows.map(row => [row.id, row.inputs ?? {}]))
  return id => active.get(id)
}

async function readConnection(db: Queryable, id: string) {
  const { rows: [found] } = await db.query<{ id: string; kind: string; extensionId: string | null; enabled: boolean }>(
    `SELECT id, kind, extension_id AS "extensionId", enabled FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managedIntegrationSql()}`, [id])
  if (!found) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return found
}

type CatalogResource = { id: string; key: string; label: string; deviceClass: string | null; capabilities: string[]; enabled: boolean }

async function readCatalog(db: Queryable, integrationId: string) {
  const { rows } = await db.query<CatalogResource>(`
    SELECT id, external_key AS key, label, device_class AS "deviceClass", capabilities, enablement_id IS NOT NULL AS enabled
    FROM haku_v1.resources WHERE integration_id = $1 AND retired_at IS NULL ORDER BY catalog_order NULLS LAST, lower(label), id
  `, [integrationId])
  return rows
}

/** The household defaults that stand for a resource, chosen or by Automatic, with the capability each needs. */
function defaultUses({ resolved, ...chosen }: Awaited<ReturnType<typeof readHouseholdDefaults>>) {
  return [
    ...chosen.calendars.map(id => [id, householdDefaultCapabilities.calendars] as const),
    [chosen.holidayCalendar, householdDefaultCapabilities.holidayCalendar] as const,
    [chosen.weather ?? resolved.weather, householdDefaultCapabilities.weather] as const,
    [chosen.mediaPlayer ?? resolved.mediaPlayer, householdDefaultCapabilities.mediaPlayer] as const,
  ].flatMap(([id, capability]) => id ? [{ id, capability }] : [])
}

type Use = { resource: CatalogResource; needs: Set<string>; widgets: Set<string>; household: boolean }

async function readUses(db: Queryable, sourceId: string) {
  // One after the other: a transaction's client runs one query at a time.
  const catalog = await readCatalog(db, sourceId)
  const displays = await readDisplays(db)
  const inputsOf = await readInputs(db)
  const defaults = await readHouseholdDefaults(db)
  // What published widgets use, by the versions their revision pins.
  const { rows: pinned } = await db.query<{ resourceId: string; capability: string }>(`
    SELECT DISTINCT binding.resource_id AS "resourceId", binding.capability FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.integration_id = $1
    WHERE NOT display.archived
  `, [sourceId])
  const uses = new Map<string, Use>()
  const byId = new Map(catalog.map(resource => [resource.id, resource]))
  const use = (id: string) => {
    const resource = byId.get(id)
    if (!resource) return undefined
    const found = uses.get(id) ?? { resource, needs: new Set<string>(), widgets: new Set<string>(), household: false }
    uses.set(id, found)
    return found
  }
  const affected: V1IntegrationReplacementPlan['displays'] = []
  for (const display of displays) {
    const widgets = new Map<string, Set<string>>()
    for (const configuration of [display.published, display.draft]) {
      if (!configuration) continue
      for (const bound of boundResources(configuration, inputsOf)) {
        const found = use(bound.resourceId)
        if (!found) continue
        if (bound.capability) found.needs.add(bound.capability)
        found.widgets.add(`${display.id}:${bound.instanceId}`)
        widgets.set(bound.instanceId, (widgets.get(bound.instanceId) ?? new Set()).add(bound.resourceId))
      }
    }
    if (widgets.size) affected.push({
      id: display.id, name: display.name, widgets: [...widgets.values()].map(ids => [...ids]), published: display.published !== null,
      unpublishedEdits: display.published !== null && display.draft !== null &&
        !isDeepStrictEqual(withoutBuiltInCovers(display.published), display.draft),
    })
  }
  for (const { id, capability } of defaultUses(defaults)) {
    const found = use(id)
    if (found) { found.household = true; found.needs.add(capability) }
  }
  for (const { resourceId, capability } of pinned) uses.get(resourceId)?.needs.add(capability)
  return { uses: [...uses.values()], displays: affected }
}

/** The target's resources, with only the capabilities a widget may read from this connection. */
async function readCandidates(db: Queryable, target: { id: string; extensionId: string | null }) {
  const { rows } = await db.query<{ name: string; extensionId: string }>('SELECT name, extension_id AS "extensionId" FROM haku_v1.extension_capabilities')
  const owners = new Map(rows.map(row => [row.name, row.extensionId]))
  return (await readCatalog(db, target.id)).filter(resource => resource.enabled).map(resource => ({
    ...resource, capabilities: resource.capabilities.filter(name => Object.hasOwn(standardRegistry, name) || owners.get(name) === target.extensionId),
  }))
}

/** What replacing would touch, and with a replacement chosen, which of its resources suit each one in use. */
export async function planReplacement(db: Queryable, sourceId: string, targetId: string | null): Promise<V1IntegrationReplacementPlan> {
  const source = await readConnection(db, sourceId)
  const { uses, displays } = await readUses(db, sourceId)
  const target = targetId ? await readConnection(db, targetId) : null
  if (target?.id === source.id) throw new V1Problem(422, 'SAME_INTEGRATION', 'Unprocessable Content')
  const candidates = target ? await readCandidates(db, target) : []
  const matches = target ? matchResources(uses.map(({ resource, needs }) => ({ ...resource, needs: [...needs] })), candidates,
    source.kind === target.kind && source.extensionId === target.extensionId) : new Map()
  const { rows: [{ photoDisplays } = { photoDisplays: 0 }] } = await db.query<{ photoDisplays: number }>(
    `SELECT count(DISTINCT id)::int AS "photoDisplays" FROM (${displaysShowingPhotosSql('$1::uuid[]')}) AS showing`, [[sourceId]])
  const needed = new Set(uses.flatMap(use => [...use.needs]))
  return {
    resources: uses.map(({ resource, needs, widgets, household }) => ({
      id: resource.id, label: resource.label, needs: [...needs].sort(), widgetCount: widgets.size, householdDefault: household,
      match: matches.get(resource.id) ?? null,
    })),
    // Only what could stand in for something in use.
    candidates: candidates.filter(candidate => candidate.capabilities.some(name => needed.has(name)))
      .map(({ id, label, capabilities }) => ({ id, label, capabilities: capabilities.filter(name => needed.has(name)) })),
    displays,
    photoDisplays,
  }
}

type DisplayUndo = {
  id: string; name: string
  published: { revisionId: string; configuration: V1Configuration } | null
  draft: { version: number; configuration: V1Configuration } | null
}
type Undo = { expiresAt: number; ownerId: string; sourceId: string; targetId: string; displays: DisplayUndo[]; defaults: { before: V1HouseholdDefaults; after: V1HouseholdDefaults } | null }

const undoMs = 15 * 60_000

/** Publishes one display again with the widget versions its revision pins. */
async function republish(db: PoolClient, displayId: string, revisionId: string, configuration: V1Configuration, audit: AuditActor) {
  const { rows: versions } = await db.query<WidgetVersion<WidgetManifest>>(`
    SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
      version.artifact AS "package", version.created_at AS "createdAt"
    FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE widget.display_id = $1 AND widget.revision_id = $2
  `, [displayId, revisionId])
  const revision = await appendRevision(db, displayId, configuration, await prepareRevisionBindings(db, displayId, configuration, versions))
  await recordAudit(db, audit, 'display.publish', [displayId, revision!.id])
  return revision!.id
}

async function writeDraft(db: PoolClient, displayId: string, configuration: V1Configuration) {
  const { rows: [draft] } = await db.query<{ version: number }>(
    'UPDATE haku_v1.display_drafts SET document = $2, version = version + 1 WHERE display_id = $1 RETURNING version', [displayId, configuration])
  return draft!.version
}

/** Runs one display's changes; one that can't be published is left exactly as it was and reported. */
async function attempt(db: PoolClient, change: () => Promise<void>) {
  await db.query('SAVEPOINT replace_display')
  try {
    await change()
    await db.query('RELEASE SAVEPOINT replace_display')
    return true
  } catch (error) {
    if (!(error instanceof V1Problem) || error.status !== 422) throw error
    await db.query('ROLLBACK TO SAVEPOINT replace_display')
    return false
  }
}

export async function lockSpaces(db: PoolClient) {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM haku_v1.spaces WHERE NOT archived ORDER BY id')
  for (const { id } of rows) await lockSpace(db, id)
}

const swapDefaults = (defaults: Awaited<ReturnType<typeof readHouseholdDefaults>>, swaps: Swaps): V1HouseholdDefaults => {
  const { resolved, ...chosen } = defaults
  const swap = (id: string | null) => id && (swaps.get(id) ?? id)
  // An Automatic default that stands for a replaced resource now names the new one.
  const automatic = (id: string | null, now: string | null) => id ? swap(id) : now && swaps.has(now) ? swaps.get(now)! : null
  return {
    ...chosen, calendars: [...new Set(chosen.calendars.map(id => swap(id)!))], holidayCalendar: swap(chosen.holidayCalendar),
    weather: automatic(chosen.weather, resolved.weather), mediaPlayer: automatic(chosen.mediaPlayer, resolved.mediaPlayer),
  }
}

const chosenOf = ({ resolved: _resolved, ...chosen }: Awaited<ReturnType<typeof readHouseholdDefaults>>): V1HouseholdDefaults => chosen

export function createReplacements(pool: Pool, published: (displayIds: string[]) => void, now = Date.now) {
  // The last replacements can be undone for a while. They live here, so a restart ends them, as a retired connection does.
  const undos = new Map<string, Undo>()
  const sweep = () => { for (const [id, undo] of undos) if (undo.expiresAt < now()) undos.delete(id) }

  /** Saves defaults and publishes the displays that follow them. The household row is never held with Spaces locked. */
  async function saveDefaults(defaults: V1HouseholdDefaults, audit: AuditActor) {
    await inV1Transaction(pool, async db => {
      await saveHouseholdDefaults(db, defaults)
      await recordAudit(db, audit, 'household.defaults.set', [])
    })
  }

  return {
    plan: (sourceId: string, targetId: string | null) => inV1Transaction(pool, db => planReplacement(db, sourceId, targetId)),

    async replace(sourceId: string, targetId: string, chosen: { from: string; to: string }[], ownerId: string, audit: AuditActor): Promise<V1IntegrationReplacement> {
      sweep()
      const swaps = new Map(chosen.map(({ from, to }) => [from, to]))
      const defaults = await inV1Transaction(pool, async db => {
        const plan = await planReplacement(db, sourceId, targetId)
        const candidates = new Map(plan.candidates.map(candidate => [candidate.id, candidate]))
        const inUse = new Map(plan.resources.map(resource => [resource.id, resource]))
        const issues = chosen.flatMap(({ from, to }, index) => {
          const resource = inUse.get(from)
          const candidate = candidates.get(to)
          // Something stopped using it since the Owner looked: nothing to swap, so nothing wrong.
          if (!resource) return []
          if (!candidate) return [{ path: `/resources/${index}/to`, code: 'RESOURCE_UNAVAILABLE', message: 'Choose an active, enabled resource.' }]
          return resource.needs.every(name => candidate.capabilities.includes(name)) ? []
            : [{ path: `/resources/${index}/to`, code: 'INCOMPATIBLE_RESOURCE', message: 'Choose a resource with the capabilities these widgets use.' }]
        })
        if (issues.length) throw new V1Problem(422, 'INVALID_REPLACEMENT', 'Unprocessable Content', undefined, { issues: issues.slice(0, 100) })
        const current = await readHouseholdDefaults(db)
        const next = swapDefaults(current, swaps)
        return isDeepStrictEqual(next, chosenOf(current)) ? null : { before: chosenOf(current), after: next }
      })
      if (defaults) await saveDefaults(defaults.after, audit)

      const done = await inV1Transaction(pool, async db => {
        await lockSpaces(db)
        const changed: (DisplayUndo & { widgetCount: number })[] = []
        const kept: { id: string; name: string }[] = []
        for (const display of await readDisplays(db, true)) {
          const live = display.published && swapResources(display.published, swaps)
          const draft = display.draft && swapResources(display.draft, swaps)
          const widgets = new Set([...live?.widgetIds ?? [], ...draft?.widgetIds ?? []])
          if (!widgets.size) continue
          const undo: DisplayUndo = { id: display.id, name: display.name, published: null, draft: null }
          const replaced = await attempt(db, async () => {
            if (live?.widgetIds.length) {
              undo.published = { revisionId: await republish(db, display.id, display.activeRevisionId!, live.configuration, audit), configuration: display.published! }
            }
            if (draft?.widgetIds.length) {
              if (display.draftVersion === maximumDraftVersion) throw new V1Problem(422, 'DRAFT_LIMIT', 'Unprocessable Content')
              undo.draft = { version: await writeDraft(db, display.id, draft.configuration), configuration: display.draft! }
            }
          })
          if (replaced) changed.push({ ...undo, widgetCount: widgets.size })
          else kept.push({ id: display.id, name: display.name })
        }
        await recordAudit(db, audit, 'integration.replace', [sourceId, targetId])
        return { changed, kept }
      })
      const followers = await inV1Transaction(pool, refreshHouseholdFollowers)
      published([...new Set([...done.changed.map(display => display.id), ...followers])])

      const id = randomUUID()
      undos.set(id, { expiresAt: now() + undoMs, ownerId, sourceId, targetId, defaults, displays: done.changed.map(({ widgetCount: _count, ...undo }) => undo) })
      return {
        id, displays: done.changed.map(({ id, name, widgetCount }) => ({ id, name, widgetCount })), keptDisplays: done.kept,
        householdDefaults: defaults !== null,
      }
    },

    /** Puts back what a replacement changed. A display or draft changed since then stays as it is now. */
    async undo(id: string, ownerId: string, audit: AuditActor) {
      sweep()
      const undo = undos.get(id)
      if (!undo || undo.ownerId !== ownerId) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      await inV1Transaction(pool, async db => { await readConnection(db, undo.sourceId) })
      undos.delete(id)
      const { defaults } = undo
      if (defaults && isDeepStrictEqual(chosenOf(await readHouseholdDefaults(pool)), defaults.after)) await saveDefaults(defaults.before, audit)
      const done = await inV1Transaction(pool, async db => {
        await lockSpaces(db)
        const now = new Map((await readDisplays(db, true)).map(display => [display.id, display]))
        const restored: string[] = []
        const kept: { id: string; name: string }[] = []
        for (const { id: displayId, name, published: live, draft } of undo.displays) {
          const display = now.get(displayId)
          if (!display) continue
          const liveSame = !live || display.activeRevisionId === live.revisionId
          const draftSame = !draft || display.draftVersion === draft.version
          const back = await attempt(db, async () => {
            if (live && liveSame) await republish(db, displayId, live.revisionId, live.configuration, audit)
            if (draft && draftSame) await writeDraft(db, displayId, draft.configuration)
          })
          if (back) restored.push(displayId)
          if (!back || !liveSame || !draftSame) kept.push({ id: displayId, name })
        }
        await recordAudit(db, audit, 'integration.replace', [undo.targetId, undo.sourceId])
        return { restored, kept }
      })
      const followers = await inV1Transaction(pool, refreshHouseholdFollowers)
      published([...new Set([...done.restored, ...followers])])
      return { keptDisplays: done.kept }
    },
    /** A retired connection can't come back, so neither can what used it. */
    forget(integrationId: string) {
      for (const [id, undo] of undos) if (undo.sourceId === integrationId || undo.targetId === integrationId) undos.delete(id)
    },
  }
}
