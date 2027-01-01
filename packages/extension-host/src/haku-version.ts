// The oldest Haku an extension names (HAK-604): whether a server is new enough, and what in a release needs a newer one.
import { iconNamesIn, isExtensionIconName } from '@haku/contracts'
import type { V1ExtensionManifest, V2CapabilityDefinition } from '@haku/contracts'
import type { WidgetManifest } from '@haku/contracts/widgets'

/** The oldest Haku that reads the `haku` line. 0.1 refuses a manifest that has one. */
export const oldestHaku = '0.2.0'

const parts = (version: string) => /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(version)?.slice(1).map(Number)

/** Whether `server` is at least `oldest`. A candidate counts as its release, and a build with no version number as the newest. */
export function hakuIsAtLeast(server: string, oldest: string) {
  const has = parts(server)
  const needs = parts(oldest)
  if (!has || !needs) return true
  const index = has.findIndex((part, at) => part !== needs[at])
  return index < 0 || has[index]! > needs[index]!
}

type ReleaseContents = { manifest: V1ExtensionManifest; widgets: WidgetManifest[]; capabilities: V2CapabilityDefinition[] }
export type HakuFeature = {
  /** The first Haku that has it. */
  since: string
  /** What the author used, starting a sentence, such as "A second tap on a button". */
  name: string
  used: (release: ReleaseContents) => boolean
}

/** Whether any node, modifier or mark of the widgets passes. */
const holds = (value: unknown, test: (part: Record<string, unknown>) => boolean): boolean =>
  Array.isArray(value) ? value.some(item => holds(item, test))
    : !!value && typeof value === 'object' && (test(value as Record<string, unknown>) || Object.values(value).some(item => holds(item, test)))

const isRef = (value: unknown) => !!value && typeof value === 'object' && 'ref' in value

/**
 * What extensions can use that came after `oldestHaku`. Add an entry with every addition to the manifest, widgets or
 * capabilities, so `haku build` catches an extension that names an older Haku. Leave out a manifest setting that an
 * older Haku can ignore, such as a cosmetic one. packages/sdk/test/haku-version.test.mjs fails until that is decided.
 */
export const hakuFeatures: HakuFeature[] = [
  { since: '0.3.0', name: 'A complication', used: ({ manifest }) => !!manifest.complications?.length },
  { since: '0.3.0', name: 'A widget that passes its settings to the module',
    used: ({ widgets }) => widgets.some(widget => Object.values(widget.inputs).some(input => input.settings)) },
  { since: '0.3.0', name: 'More than 8 widgets or capabilities',
    used: ({ manifest }) => Math.max(manifest.widgets.length, manifest.capabilities?.length ?? 0) > 8 },
  { since: '0.3.0', name: 'An API key that can be left out',
    used: ({ manifest }) => !manifest.runtime?.oauth && !!manifest.connection?.settings?.some(setting => setting.key === manifest.connection!.apiKey?.setting && !setting.required) },
  { since: '0.3.0', name: 'A connection setting longer than 512 characters',
    used: ({ manifest }) => !!manifest.connection?.settings?.some(setting => setting.maxLength > 512) },
  { since: '0.3.0', name: 'A drawing over a node or its lines of text', used: ({ widgets }) => holds(widgets, part => part.op === 'over') },
  { since: '0.3.0', name: 'A frame with a maxWidth', used: ({ widgets }) => holds(widgets, part => part.op === 'frame' && part.maxWidth !== undefined) },
  { since: '0.3.0', name: 'A stroke drawn in part, or by a pen', used: ({ widgets }) => holds(widgets, part => Array.isArray(part.trim) || part.transition === 'draw') },
  { since: '0.3.0', name: 'A switch with arguments, such as on a list row', used: ({ widgets }) => holds(widgets, part => part.type === 'toggle' && !!part.args) },
  { since: '0.3.0', name: 'A list with rows that linger or wrap', used: ({ widgets }) => holds(widgets, part => part.type === 'fitList' && (part.linger !== undefined || !!part.flow)) },
  { since: '0.3.0', name: 'A condition on the next few days', used: ({ widgets }) => holds(widgets, part => part.days !== undefined && isRef(part.field)) },
  { since: '0.3.0', name: 'clock.today', used: ({ widgets }) => holds(widgets, part => part.ref === '$clock.today') },
  { since: '0.3.0', name: 'Task lists on a calendar server',
    used: ({ manifest }) => !!manifest.connection?.settings?.some(setting => setting.addresses?.guides.some(guide => guide.account?.tasks)) },
  { since: '0.3.0', name: 'A to-do list (tasks.list.v1)', used: ({ widgets }) => widgets.some(widget => Object.values(widget.inputs).some(input => input.capability === 'tasks.list.v1')) },
  { since: '0.4.0', name: 'A grid of dots', used: ({ widgets }) => holds(widgets, part => part.type === 'dots' && part.pattern !== undefined) },
  { since: '0.4.0', name: 'A chart that marks now', used: ({ widgets }) => holds(widgets, part => part.nowDot !== undefined || part.past === 'faint' || (part.type === 'now' && !!part.paint)) },
  { since: '0.4.0', name: 'A chart scale with room', used: ({ widgets }) => holds(widgets, part => part.kind === 'linear' && !!part.room) },
  { since: '0.4.0', name: 'A chart label with a unit or digits',
    used: ({ widgets }) => holds(widgets, part => part.type === 'label' && !!part.stat && (part.unit !== undefined || part.digits !== undefined)) },
  { since: '0.4.0', name: 'Icons of its own (icons.json)', used: ({ manifest }) => !!manifest.icons },
  { since: '0.4.0', name: 'Images of its own', used: ({ manifest }) => !!manifest.images },
  { since: '0.4.0', name: 'An extension icon', used: ({ manifest, widgets }) => [...iconNamesIn([manifest.icon, widgets])].some(isExtensionIconName) },
  { since: '0.4.0', name: 'An item past the tenth of a list, by its number', used: ({ widgets }) => holds(widgets, part => typeof part.ref === 'string' && /\.\d\d(?:\.|$)/.test(part.ref)) },
  { since: '0.4.0', name: 'A setting for a date, time, duration, colour or list',
    used: ({ manifest }) => !!manifest.connection?.settings?.some(setting => ['date', 'time', 'dateRange', 'timeRange', 'duration', 'color', 'list'].includes(setting.type!)) },
  { since: '0.4.0', name: 'A choice with several picks or a search', used: ({ manifest }) => !!manifest.connection?.settings?.some(setting => setting.type === 'choice' && (setting.multiple || setting.search)) },
  { since: '0.4.0', name: 'A form to add to a list', used: ({ manifest }) => !!manifest.connection?.settings?.some(setting => setting.type === 'choices' && (setting.fields || setting.forms)) },
]

/** Why the release doesn't work on the Haku its manifest names, one line each. */
export function hakuVersionProblems(release: ReleaseContents, features = hakuFeatures) {
  const named = release.manifest.compatibility.haku
  if (named === undefined) return []
  if (!hakuIsAtLeast(named, oldestHaku)) return [`haku: ${oldestHaku} is the oldest Haku this haku-sdk builds for. Set haku to '${oldestHaku}' or newer.`]
  return features.filter(feature => !hakuIsAtLeast(named, feature.since) && feature.used(release))
    .map(feature => `haku: ${feature.name} needs Haku ${feature.since}. Set haku to '${feature.since}', or remove it.`)
}
