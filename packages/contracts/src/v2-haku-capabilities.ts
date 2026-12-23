import type { V2CapabilityDefinition, V2ObjectSchema } from './v2-capabilities.ts'

// What Haku reports about itself (HAK-607): its integrations, displays and updates, for the built-in widgets that show
// them. The server is the only source, one resource for each. Names here come from the whole household (ADR-025).

/** The most integrations, displays or updates one report lists. The counts beside them cover all. */
export const hakuReportItems = 32

const text = (maxLength: number) => ({ type: 'string' as const, maxLength })
const count = { type: 'integer' as const, minimum: 0, maximum: 100_000 }
/**
 * One integration or display. `state`: `warn` needs someone to act, `down` can't be reached. `since` is when the
 * trouble began, or null while there is none or nobody knows.
 */
const item: V2ObjectSchema = {
  type: 'object',
  properties: {
    icon: text(64), name: text(64), detail: text(64),
    state: { type: 'string', maxLength: 8, enum: ['ok', 'warn', 'down'] }, word: text(24),
    since: { type: 'string', maxLength: 40, nullable: true },
  },
  required: ['icon', 'name', 'detail', 'state', 'word', 'since'],
}
const items = { type: 'array' as const, maxItems: hakuReportItems, items: item }
/** `down` counts the items with any trouble; `ready` the others. */
const health = {
  report: { type: 'object' as const, properties: { ready: count, total: count, down: count, items }, required: ['ready', 'total', 'down', 'items'] },
  actions: {},
}

export const hakuCapabilityDefinitions: readonly V2CapabilityDefinition[] = [
  {
    name: 'haku.status.v1',
    report: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' }, trouble: count, headline: text(32), detail: text(96),
        ready: count, integrations: count, online: count, displays: count,
        updates: count, version: text(64), items,
      },
      required: ['ok', 'trouble', 'headline', 'detail', 'ready', 'integrations', 'online', 'displays', 'updates', 'version', 'items'],
    },
    actions: {},
  },
  { name: 'haku.integrations.v1', ...health },
  { name: 'haku.displays.v1', ...health },
  {
    name: 'haku.updates.v1',
    report: {
      type: 'object',
      properties: {
        // `haku`: a newer Haku is out, and `latest` names it. `fresh`: nothing has an update.
        version: text(64), latest: { type: 'string', maxLength: 64, nullable: true }, haku: { type: 'boolean' },
        fresh: { type: 'boolean' }, count,
        // When Haku last looked, or null before the first look.
        checked: { type: 'string', maxLength: 40, nullable: true },
        // The updates in a word or two, and where Haku itself stands: a newer version, the latest, or not known.
        headline: text(32), note: text(32),
        items: {
          type: 'array', maxItems: hakuReportItems,
          items: {
            type: 'object',
            properties: { icon: text(64), name: text(64), from: text(64), to: text(64), note: text(32) },
            required: ['icon', 'name', 'from', 'to', 'note'],
          },
        },
      },
      required: ['version', 'latest', 'haku', 'fresh', 'count', 'checked', 'headline', 'note', 'items'],
    },
    actions: {},
  },
]

/** The capabilities only Haku itself reports. Each has one resource, so a new widget can start bound to it. */
export const hakuCapabilities: ReadonlySet<string> = new Set(hakuCapabilityDefinitions.map(({ name }) => name))
