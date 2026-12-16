// This API accepts development revisions only. Nothing here registers production routes or device transports.
import { createHash, randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import { z } from 'zod'
import { v2ReportValidator, v2ValueValidator } from '@haku/contracts'
import { conditionMatches, drawerControls, rangeLimits, readBinding, stepDomain, canonicalJson, guidelineHints, effectiveReaction, isEventKind, isWidget, reactionChangeIssue, v3Reactions, parseManifest, previewHints, v3EventKinds, validateManifest, validateSettings } from '@haku/contracts/v3'
import { measure } from './measurement.mjs'
import { clock, fixtures, labDisplays, registry, spaceOf, spaces, sun, zone } from './fixtures.mjs'
import { readFileSync } from 'node:fs'
import { startRunner } from '../../src/v1/modules/integrations/runtime/host.ts'
import { runtimeDeclarationSchema } from '../../src/v1/modules/integrations/runtime/registry.ts'

const digestOf = data => createHash('sha256').update(canonicalJson(data)).digest('hex')
const profile = 'development'
const environment = z.strictObject({
  locale: z.enum(['en-GB','ja-JP']).default('en-GB'),
  theme: z.enum(['dark','light']).default('dark'), tinted: z.boolean().default(false),
  keyColor: z.enum(['#28C697','#C8A2FF']).default('#28C697'),
  font: z.enum(['sans','mono']).default('sans'), hourCycle: z.enum(['h12','h23']).default('h23'),
  firstWeekday: z.union([z.literal(0),z.literal(1),z.literal(6)]).default(1),
  lowPower: z.boolean().default(false), reducedMotion: z.boolean().default(false),
})
const placement = z.strictObject({
  key: z.string(), release: z.string(), footprint: z.string(),
  bindings: z.record(z.string(), z.string()), settings: z.record(z.string(), z.unknown()),
  environment: environment.prefault({}), profile: z.literal(profile).optional(), digest: z.string(), registryDigest: z.string(),
  // Doc 29: the complication chosen for each slot of a page layout, with its own bindings and settings.
  complications: z.record(z.string(), z.strictObject({
    key: z.string(), release: z.string(), bindings: z.record(z.string(), z.string()).default({}), settings: z.record(z.string(), z.unknown()).default({}),
  })).optional(),
  // HAK-262: publish as the page (the default) or as the screen saver, which must be a Full Page layout.
  target: z.enum(['page', 'screenSaver', 'cover']).optional(),
  // HAK-263: the event kind a cover target opens for. Its presenting input is filled from each event's resource.
  event: z.string().max(64).optional(),
})
const raisedEvent = z.strictObject({
  kind: z.string().max(64), resourceId: z.string().max(128), phase: z.enum(['raise', 'resolve']).default('raise'),
})
const reactionChange = z.strictObject({
  kind: z.string().max(64), scope: z.string().max(32), reaction: z.enum(v3Reactions),
})
const command = z.strictObject({
  revisionId: z.uuid(), input: z.string(), action: z.string(), args: z.record(z.string(), z.unknown()),
})

class Problem extends Error {
  constructor(status, code, message, issues) {
    super(message)
    this.status = status
    this.body = { code, message, issues }
  }
}
function validate(issues) {
  const errors = issues.filter(item => item.severity === 'error')
  if (errors.length) throw new Problem(422, errors[0].code, errors[0].hint, errors)
}
function parse(schema, body) {
  const result = schema.safeParse(body)
  if (!result.success) throw new Problem(422, 'INVALID_REQUEST', 'Check the development request fields.', result.error.issues)
  return result.data
}

async function transaction(pool, action) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await action(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}

async function resources(db, catalog) {
  const { rows } = await db.query('SELECT id, report FROM demo.reports')
  const state = new Map(rows.map(row => [row.id, row.report]))
  return catalog.map(resource => {
    const report = state.get(resource.id) ?? resource.report
    if (report !== null) parse(v2ReportValidator(registry[resource.capability]), report)
    return { complete: true, ...resource, report }
  })
}

/** A group after one member switched: its items, its count and whether any is on. */
function memberSwitched(report, { member, isOn }) {
  const items = report.members.items.map(item => item.key === member ? { ...item, isOn } : item)
  const on = items.filter(item => item.isOn).length
  return { ...report, isOn: on > 0, members: { ...report.members, items, on } }
}

// Only semantic actions declared in the placed layout are eligible for the simulated device.
function actionsOf(node, scope) {
  if (scope && !conditionMatches(node.when,scope)) return []
  if (node.type === 'grid') return node.cells.flatMap(cell=>actionsOf(cell.child,scope))
  // A scrubbing bar (HAK-312) seeks like a range from 0 to the track's length, while its own conditions hold.
  if (node.type === 'progress') return node.seek && (!scope || conditionMatches(node.seek.when,scope))
    ? [{ type:'range', action:node.seek.action, arg:node.seek.arg, value:node.value, min:0, max:604800, step:1, limits:{ max:node.total } }] : []
  if (['button','stepper','toggle','range','choice'].includes(node.type))
    return [node, ...(node.tap ? [node.tap] : []), ...(node.chip ? actionsOf(node.chip,scope) : [])]
  return node.children?.flatMap(child=>actionsOf(child,scope)) ?? []
}

// Bind a package's inputs to catalog resources, keeping only the actions its controls (or a complication's tap) can send.
function bindInputs(manifest, bindings, catalog, controls) {
  for (const input of Object.keys(bindings)) {
    if (!Object.hasOwn(manifest.inputs, input)) throw new Problem(422, 'UNKNOWN_INPUT', 'Remove undeclared bindings.')
  }
  const bound = Object.create(null)
  for (const [alias, input] of Object.entries(manifest.inputs)) {
    const id = bindings[alias]
    if (id === undefined && input.optional) continue
    const resource = catalog.find(item => item.id === id)
    if (!resource || resource.capability !== input.capability)
      throw new Problem(422, 'INVALID_BINDING', 'Bind ' + alias + ' to an available ' + input.capability + ' resource.')
    const actions = resource.actions.filter(name => controls.some(c => c.action.input === alias && c.action.name === name))
    bound[alias] = { ...resource, actions }
  }
  return bound
}

/**
 * Doc 29: resolve the complications placed in a page layout's slots. Each keeps its own bindings and grants; the face
 * gets only resolved text on the Display. A required slot must be filled, and each complication's shape must fit its slot.
 */
function resolveSlots(manifest, instance, packages, catalog) {
  const slots = manifest.slots ?? {}
  const chosen = instance.complications ?? {}
  if (instance.footprint !== 'page' && Object.keys(chosen).length) throw new Problem(422, 'SLOT_PAGE_ONLY', 'Choose complications for a page layout only.')
  const resolved = Object.create(null)
  for (const [name, choice] of Object.entries(chosen)) {
    const slot = slots[name]
    if (!slot) throw new Problem(422, 'SLOT_UNKNOWN', 'Choose complications only for declared slots.')
    const artifact = packages.get(choice.key + '@' + choice.release)
    if (!artifact) throw new Problem(404, 'MISSING_PACKAGE', 'Import the complication for slot ' + name + ' first.')
    const complication = artifact.manifest
    if (complication.kind !== 'complication') throw new Problem(422, 'NOT_A_COMPLICATION', 'Slot ' + name + ' takes a complication, not a widget.')
    validate(validateManifest(complication, registry))
    if (!slot.accepts.includes(complication.shape))
      throw new Problem(422, 'SLOT_SHAPE', 'Slot ' + name + ' takes ' + slot.accepts.join(' or ') + ' complications.')
    validate(validateSettings(complication, choice.settings))
    const tap = complication.tap ? [complication.tap] : []
    resolved[name] = { key: complication.key, release: complication.release, digest: artifact.digest, manifest: complication,
      settings: choice.settings, bindings: choice.bindings, resources: bindInputs(complication, choice.bindings, catalog, tap) }
  }
  if (instance.footprint === 'page') for (const [name, slot] of Object.entries(slots)) {
    if (slot.required && !resolved[name]) throw new Problem(422, 'SLOT_REQUIRED', 'Choose a complication for the required slot ' + name + '.')
  }
  return resolved
}

async function complicationPackages(db, instance) {
  const choices = Object.values(instance.complications ?? {})
  const packages = new Map()
  for (const { key, release } of choices) {
    const { rows: [row] } = await db.query('SELECT digest,manifest FROM demo.packages WHERE key=$1 AND release=$2', [key, release])
    if (row) packages.set(key + '@' + release, row)
  }
  return packages
}

function resolve(instance, artifact, catalog, registryDigest, packages = new Map()) {
  const { digest, manifest } = artifact
  if (digest !== digestOf(manifest) || instance.digest !== digest)
    throw new Problem(409, 'PACKAGE_CHANGED', 'Reload the package before publishing.')
  if (instance.registryDigest !== registryDigest)
    throw new Problem(409, 'REGISTRY_CHANGED', 'Refresh the registry and republish.')
  validate(validateManifest(manifest, registry))
  // Doc 29: a complication has no layouts. It reaches a page only through a Full Page widget's slot.
  if (!isWidget(manifest)) throw new Problem(422, 'NOT_A_WIDGET', 'Place a widget. Complications are chosen for a Full Page widget’s slots.')
  validate(validateSettings(manifest, instance.settings))
  // A page may have one layout per orientation; the controls of every layout for the footprint are eligible.
  const layouts = manifest.layouts.filter(layout => layout.footprint === instance.footprint)
  if (!layouts.length) throw new Problem(422, 'UNSUPPORTED_LAYOUT', 'Choose a declared footprint.')
  // The drawer opens from every layout (by long-press if not by its button), so its rows count as the layout's controls.
  const controls = [...layouts.flatMap(layout => actionsOf(layout.interactive ?? layout.root)), ...drawerControls(manifest.drawer)]
  const bound = bindInputs(manifest, instance.bindings, catalog, controls)
  const complications = resolveSlots(manifest, instance, packages, catalog)
  return { ...instance, digest, manifest, registryDigest, resources: bound, complications, profile }
}

export function createServer(pool, catalog = fixtures, checkPresentation = measure) {
  const app = Fastify()
  const registryDigest = digestOf(registry)
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof Problem) return reply.code(error.status).send(error.body)
    if (error.statusCode === 413) return reply.code(413).send({ code: 'TOO_LARGE', message: 'Request exceeds server ingress limit.' })
    return reply.code(500).send({ code: 'SERVER_ERROR', message: 'The development request failed.' })
  })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('cache-control', 'no-store')
    if (request.url !== '/api/v3/handshake' && request.headers['x-haku-format'] !== '3')
      throw new Problem(409, 'CLIENT_UPDATE_REQUIRED', 'Reload a development client supporting widget format 3.')
  })
  // Keep JSON source intact until duplicate package members have been checked by the shared parser.
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, source, done) => {
    if (request.routeOptions.url === '/api/v3/packages') return done(null, source)
    try { done(null, JSON.parse(source)) }
    catch { done(new Problem(400, 'INVALID_JSON', 'Send valid JSON.')) }
  })
  app.get('/api/v3/handshake', async () => ({ formatVersion: 3, profile, clock, zone, sun, registryDigest }))
  app.get('/api/v3/registry', async () => registry)
  app.get('/api/v3/resources', () => resources(pool, catalog))
  app.get('/api/v3/packages', async () => (await pool.query('SELECT manifest,digest FROM demo.packages ORDER BY key,release')).rows)
  app.post('/api/v3/packages', async request => {
    const { manifest, diagnostics } = parseManifest(request.body, registry)
    validate(diagnostics)
    const digest = digestOf(manifest)
    const { key, release } = manifest
    return transaction(pool, async db => {
      await db.query('INSERT INTO demo.packages VALUES ($1,$2,$3,$4) ON CONFLICT (key,release) DO NOTHING', [key, release, digest, manifest])
      const { rows: [saved] } = await db.query('SELECT digest,manifest FROM demo.packages WHERE key=$1 AND release=$2', [key, release])
      if (saved.digest !== digest) throw new Problem(409, 'IMMUTABLE_RELEASE', 'Choose a new release for changed package content.')
      // Guideline hints ride along with a successful import; they never block it.
      return { ...saved, hints: isWidget(manifest) ? [...guidelineHints(manifest), ...previewHints(manifest)] : [] }
    })
  })

  app.post('/api/v3/revisions', async request => {
    const body = parse(placement, request.body)
    if (body.target === 'screenSaver' && body.footprint !== 'page')
      throw new Problem(422, 'SCREEN_SAVER_PAGE_ONLY', 'Choose the Full Page layout for the screen saver.')
    if (body.target === 'cover') {
      if (body.footprint !== 'page') throw new Problem(422, 'COVER_PAGE_ONLY', 'Choose the Full Page layout for a cover.')
      if (!body.event || !isEventKind(body.event)) throw new Problem(422, 'EVENT_UNKNOWN', 'Choose a host event kind for the cover.')
    }
    return transaction(pool, async db => {
      const { rows: [artifact] } = await db.query('SELECT digest,manifest FROM demo.packages WHERE key=$1 AND release=$2', [body.key, body.release])
      if (!artifact) throw new Problem(404, 'MISSING_PACKAGE', 'Import this package first.')
      if (body.target === 'cover' && !artifact.manifest.presents?.some(item => item.event === body.event))
        throw new Problem(422, 'NOT_A_COVER', 'This widget doesn’t present that event. Declare it in presents.')
      const revision = resolve(body, artifact, await resources(db, catalog), registryDigest, await complicationPackages(db, body))
      const revisionId = randomUUID()
      let measurement
      try {
        measurement = await checkPresentation(revision)
        if (!measurement?.evidence?.inputDigest) throw Error('Missing measurement evidence')
      } catch (error) {
        app.log.warn(error)
        throw new Problem(503, 'MEASUREMENT_UNAVAILABLE', 'Preview only. Check the trusted Chrome worker and curated font assets.')
      }
      validate(measurement.issues)
      // While measurement was in progress, a simulated grant or report may have changed.
      await db.query('SELECT revision FROM demo.active FOR UPDATE')
      const refreshed = resolve(body, artifact, await resources(db, catalog), registryDigest, await complicationPackages(db, body))
      if (digestOf(refreshed) !== digestOf(revision)) throw new Problem(409, 'STALE_MEASUREMENT', 'Resource changed. Refresh and republish.')
      revision.evidence = measurement.evidence
      const grants = Object.fromEntries(Object.entries(revision.resources).map(([alias, resource]) => [alias, resource.actions]))
      // Each complication keeps its own grants, separate from the face's.
      const complicationGrants = Object.fromEntries(Object.entries(revision.complications).map(([slot, item]) =>
        [slot, Object.fromEntries(Object.entries(item.resources).map(([alias, resource]) => [alias, resource.actions]))]))
      await db.query('INSERT INTO demo.revisions VALUES ($1,$2,$3,$4)', [revisionId, artifact.digest, registryDigest, { ...body, grants, complicationGrants, evidence: revision.evidence }])
      if (body.target === 'cover')
        await db.query('INSERT INTO demo.covers VALUES ($1,$2) ON CONFLICT (event) DO UPDATE SET revision=excluded.revision', [body.event, revisionId])
      else {
        const table = body.target === 'screenSaver' ? 'demo.screen_saver' : 'demo.active'
        await db.query(`INSERT INTO ${table} VALUES (true,$1) ON CONFLICT (singleton) DO UPDATE SET revision=excluded.revision`, [revisionId])
      }
      return { ...revision, revisionId }
    })
  })

  async function active(db, table = 'demo.active', revision) {
    const { rows: [row] } = revision ? await db.query(`
      SELECT r.id, r.instance, r.registry_digest, p.digest, p.manifest
      FROM demo.revisions r JOIN demo.packages p ON r.digest = p.digest WHERE r.id = $1`, [revision]) : await db.query(`
      SELECT r.id, r.instance, r.registry_digest, p.digest, p.manifest
      FROM ${table} a JOIN demo.revisions r ON a.revision = r.id JOIN demo.packages p ON r.digest = p.digest
      FOR UPDATE OF a`)
    if (!row && table !== 'demo.active') throw new Problem(404, 'NO_SCREEN_SAVER', 'No screen saver is published.')
    if (!row) throw new Problem(404, 'NO_REVISION', 'Publish a development revision first.')
    const { grants, complicationGrants = {}, ...instance } = row.instance
    const result = resolve({ ...instance, registryDigest: row.registry_digest }, row, await resources(db, catalog), registryDigest, await complicationPackages(db, instance))
    for (const [alias, item] of Object.entries(result.resources)) item.actions = item.actions.filter(action => grants[alias].includes(action))
    for (const [slot, complication] of Object.entries(result.complications)) for (const [alias, item] of Object.entries(complication.resources))
      item.actions = item.actions.filter(action => complicationGrants[slot]?.[alias]?.includes(action))
    return { ...result, revisionId: row.id }
  }
  app.get('/api/v3/revisions/active', () => transaction(pool, active))
  app.get('/api/v3/revisions/screen-saver', () => transaction(pool, db => active(db, 'demo.screen_saver')))
  app.delete('/api/v3/revisions/screen-saver', async (_, reply) => {
    await transaction(pool, db => db.query('DELETE FROM demo.screen_saver'))
    return reply.code(204).send()
  })
  // HAK-263/264: events. One occurrence per dedupe value: raising it again extends it, resolving starts the kind's
  // linger. The lab keeps them in memory. They come from Send test, or from the lab extension's ctx.events.
  const events = new Map()
  const liveEvents = now => [...events.values()].filter(item => !item.resolvedAt || Date.parse(item.resolvedAt) + v3EventKinds[item.kind].lingerMs > now)
  async function raiseEvent({ kind, resourceId, phase = 'raise', id, dedupe = kind + ':' + resourceId }) {
    if (!isEventKind(kind)) throw new Problem(422, 'EVENT_UNKNOWN', 'Raise a host event kind, such as media.playing.')
    const resource = (await resources(pool, catalog)).find(item => item.id === resourceId)
    if (!resource || resource.capability !== v3EventKinds[kind].capability)
      throw new Problem(422, 'EVENT_RESOURCE', 'Choose a resource of the event kind’s capability.')
    const now = new Date().toISOString()
    const previous = events.get(dedupe)
    if (phase === 'resolve') {
      if (!previous) throw new Problem(404, 'NO_EVENT', 'Nothing to resolve.')
      previous.resolvedAt = now
      return previous
    }
    const spec = v3EventKinds[kind]
    const next = { id: previous && !previous.resolvedAt ? previous.id : id ?? randomUUID(), kind, title: spec.title, urgency: spec.urgency,
      at: now, resourceId: resource.id, source: resource.label, space: spaceOf(resource.id), dedupe, resolvedAt: null, lingerMs: spec.lingerMs }
    events.set(dedupe, next)
    return next
  }
  app.post('/api/v3/events', async request => {
    const body = parse(raisedEvent, request.body)
    return raiseEvent(body)
  })

  // HAK-264: reactions. The integration's choice per kind caps every display's; each display has its own per kind.
  const reactions = { integration: new Map(), displays: new Map() }
  const displayReaction = (display, kind) => reactions.displays.get(display + '|' + kind)
  app.get('/api/v3/reactions', () => ({
    spaces,
    displays: labDisplays,
    kinds: Object.entries(v3EventKinds).map(([kind, spec]) => ({
      kind, title: spec.title, urgency: spec.urgency, suggests: spec.suggests,
      integration: reactions.integration.get(kind) ?? spec.suggests,
      displays: Object.fromEntries(labDisplays.map(display => [display.id, displayReaction(display.id, kind) ?? reactions.integration.get(kind) ?? spec.suggests])),
    })),
  }))
  app.put('/api/v3/reactions', async request => {
    const body = parse(reactionChange, request.body)
    // The lab has no sign-in: the client says who it acts as. Production takes the role from the session.
    const role = request.headers['x-haku-role'] === 'editor' ? 'editor' : 'owner'
    const issue = reactionChangeIssue(body.kind, body.reaction, role)
    if (issue) throw new Problem(issue.code === 'OWNER_ONLY' ? 403 : 422, issue.code, issue.message)
    if (body.scope === 'integration') reactions.integration.set(body.kind, body.reaction)
    else if (labDisplays.some(display => display.id === body.scope)) reactions.displays.set(body.scope + '|' + body.kind, body.reaction)
    else throw new Problem(404, 'NO_DISPLAY', 'Choose a display or the integration.')
    return { ok: true }
  })
  // Without a display, every live event; with one, only those it reacts to, each with its reaction.
  app.get('/api/v3/events', async request => {
    const live = liveEvents(Date.now())
    const display = labDisplays.find(item => item.id === request.query?.display)
    if (!display) return live
    const { rows: covered } = await pool.query('SELECT event FROM demo.covers')
    const { rows: [page] } = await pool.query('SELECT r.instance FROM demo.active a JOIN demo.revisions r ON a.revision = r.id')
    const shown = new Set(Object.values(page?.instance.bindings ?? {}))
    return live.flatMap(item => {
      const reaction = effectiveReaction({
        kind: item.kind, integration: reactions.integration.get(item.kind), display: displayReaction(display.id, item.kind),
        sameSpace: item.space === display.space, hasCover: covered.some(row => row.event === item.kind), pageShowsResource: shown.has(item.resourceId),
      })
      return reaction === 'off' ? [] : [{ ...item, reaction, page: reaction === 'rotate' ? 'page' : undefined }]
    })
  })

  // The lab extension runs in the production sandbox and raises media.playing when a player it owns starts.
  let extension
  const labExtension = () => extension ??= startRunner({
    code: readFileSync(new URL('./lab-extension.js', import.meta.url), 'utf8'),
    runtime: runtimeDeclarationSchema.parse({ actions: true, events: [{ kind: 'media.playing', suggests: 'cover' }] }),
    values: {}, household: null,
    onLog: (level, message) => app.log[level === 'debug' ? 'debug' : 'info'](message),
    events: {
      raise: async event => {
        try { await raiseEvent({ kind: event.kind, resourceId: event.key, id: event.id, dedupe: event.dedupe }) }
        catch (error) { return error instanceof Problem ? error.body.message : 'The event was refused.' }
      },
      resolve: async id => {
        const item = [...events.values()].find(entry => entry.id === id)
        if (item) await raiseEvent({ kind: item.kind, resourceId: item.resourceId, phase: 'resolve', dedupe: item.dedupe })
      },
    },
  })
  app.addHook('onClose', async () => { if (extension) (await extension.catch(() => undefined))?.stop() })
  // A cover's presenting input is filled with the newest live event's resource for its kind.
  async function cover(db, revisionId) {
    const { rows: [row] } = await db.query(`
      SELECT c.event, r.id, r.instance, r.registry_digest, p.digest, p.manifest
      FROM demo.covers c JOIN demo.revisions r ON c.revision = r.id JOIN demo.packages p ON r.digest = p.digest
      WHERE r.id = $1`, [revisionId])
    if (!row) return undefined
    const { grants, complicationGrants, ...instance } = row.instance
    const input = row.manifest.presents.find(item => item.event === row.event).input
    const occurrence = liveEvents(Date.now()).filter(item => item.kind === row.event).sort((a, b) => b.at.localeCompare(a.at))[0]
    if (!occurrence) throw new Problem(409, 'NO_EVENT', 'The cover’s event has ended.')
    const result = resolve({ ...instance, bindings: { ...instance.bindings, [input]: occurrence.resourceId }, registryDigest: row.registry_digest },
      row, await resources(db, catalog), registryDigest, await complicationPackages(db, instance))
    return { ...result, revisionId: row.id }
  }
  app.get('/api/v3/revisions/covers', () => transaction(pool, async db => {
    const { rows } = await db.query('SELECT event, revision FROM demo.covers')
    return Promise.all(rows.map(async ({ event, revision }) => ({ event, ...await active(db, 'demo.covers', revision) })))
  }))
  app.post('/api/v3/intents', async request => {
    const body = parse(command, request.body)
    const outcome = await intent(body)
    const { resource } = outcome
    if (resource.capability === 'media.playback.v1' && ['play', 'pause'].includes(body.action) && ['media', 'media-art'].includes(resource.id)) {
      const runner = await labExtension()
      const result = await runner.call('invoke', [{ key: resource.id, capability: resource.capability, action: body.action, args: body.args }])
      if (result.error) app.log.warn(result.error)
    }
    return outcome
  })
  const intent = body => {
    return transaction(pool, async db => {
      const page = await active(db)
      const current = page.revisionId === body.revisionId ? page : await cover(db, body.revisionId)
      if (!current) throw new Problem(409, 'STALE_REVISION', 'Reload the active revision.')
      const resource = current.resources[body.input]
      if (resource?.availability !== 'ready' || !resource.actions.includes(body.action))
        throw new Problem(403, 'ACTION_DENIED', 'This action is unavailable or no longer authorised.')
      const schema = registry[resource.capability].actions[body.action].args
      const args = parse(v2ValueValidator(schema), body.args)
      const layouts = current.manifest.layouts.filter(layout => layout.footprint === current.footprint)
      const scope = Object.fromEntries(Object.entries(current.resources).map(([key,resource])=>[key,resource.report]))
      scope.$settings = {...Object.fromEntries(Object.entries(current.manifest.settings).map(([key,setting])=>[key,setting.default])),...current.settings}
      const allowed = [...layouts.flatMap(layout => actionsOf(layout.interactive ?? layout.root,scope)), ...drawerControls(current.manifest.drawer,scope)].some(control => {
        if (control.action.input !== body.input || control.action.name !== body.action) return false
        if (control.type==='button') return canonicalJson(args) === canonicalJson(
          control.sendValue !== undefined ? {[control.arg]:control.sendValue} : control.args ?? {})
        if (Object.keys(args).length!==1 || !Object.hasOwn(args,control.arg)) return false
        const value = args[control.arg]
        if (control.type==='stepper') {
          const domain = stepDomain(control,resource.report)
          const actual = resource.report?.[control.value.ref.split('.')[1]]
          return domain && domain.index(actual)>=0 && domain.index(value)>=0
        }
        // A choice takes one of the options its input offers now (HAK-294), past the tile's limit too: the drawer has them all.
        if (control.type==='choice') {
          const options = readBinding(control.options,scope)
          return Array.isArray(options) && options.includes(value)
        }
        if (control.type !== 'range') return true
        const limits = rangeLimits(control,scope)
        const actual = readBinding(control.value,scope)
        return limits && typeof actual === 'number' && value >= limits.min && value <= limits.max &&
          (value === limits.max || Math.abs((value - limits.min) / limits.step - Math.round((value - limits.min) / limits.step)) < 1e-8)
      })
      if (!allowed) throw new Problem(422, 'INVALID_ARGUMENT', 'Choose a value within the declared control range and step.')
      // The simulated dimmer provider handles both aliases identically. No device adapter is configured.
      // A group member and a light's warmth land where their reports keep them (HAK-291); other arguments are fields.
      const report = body.action === 'setMemberPower' ? memberSwitched(resource.report, args)
        : body.action === 'setWarmth' && resource.report.warmth ? { ...resource.report, warmth: { ...resource.report.warmth, kelvin: args.kelvin } }
        : { ...resource.report, ...args, ...resource.simulatedEffects?.[body.action] }
      if (Object.hasOwn(args, 'level')) report.isOn = args.level !== 0
      parse(v2ReportValidator(registry[resource.capability]), report)
      await db.query('INSERT INTO demo.reports VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET report=excluded.report', [resource.id, report])
      return { ...body, resource: { ...resource, report } }
    })
  }
  return app
}
