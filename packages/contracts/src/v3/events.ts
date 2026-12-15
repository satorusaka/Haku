// Event kinds a Full Page widget can present as a cover (doc 29, HAK-263). The host owns the list: each kind names the
// capability of the resource it is about, so a cover's `presents` input can be bound to the event's resource, and how
// the occurrence ends. Integrations raise these through the extension runtime (HAK-264).
import type { V2ValueSchema as Schema } from '../v2-capabilities.ts'

export type V3EventKindSpec = {
  title: string
  /** The capability of the event's resource. The cover's presenting input must declare the same one. */
  capability: string
  /** How long a cover stays after the occurrence resolves, such as playback stopping. */
  lingerMs: number
}
export const v3EventKinds = {
  'media.playing': { title: 'Media playing', capability: 'media.playback.v1', lingerMs: 30_000 },
} as const satisfies Record<string, V3EventKindSpec>
export type V3EventKind = keyof typeof v3EventKinds

/** The read-only `$event` scope a cover reads: the kind's title, when it started, and the resource's name. */
export const eventScope: Schema = {
  type: 'object', required: ['kind', 'title', 'at', 'source'],
  properties: {
    kind: { type: 'string', maxLength: 64 },
    title: { type: 'string', maxLength: 80 },
    at: { type: 'string', maxLength: 40 },
    source: { type: 'string', maxLength: 120 },
  },
}
export const isEventKind = (kind: string): kind is V3EventKind => Object.hasOwn(v3EventKinds, kind)
