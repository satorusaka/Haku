import { z } from 'zod'
import { iconNameSchema, localIconNamePattern } from './icons.ts'
import { extensionImageLimits } from './extension-images.ts'
import { runtimeIssues, runtimeOAuthIssues, v1ExtensionRuntimeSchema } from './v1-extension-runtime.ts'

export const extensionRepositorySchema = z.string().max(140)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9][a-z0-9_.-]{0,99}$/)
export const extensionVersionSchema = z.string().max(64)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/)
/** A released Haku, such as 0.2.0. */
export const hakuVersionSchema = z.string().max(32).regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Name a Haku release, such as 0.2.0.')
export const extensionDigestSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const extensionIdSchema = z.string().max(80).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/)
const line = (max: number) => z.string().min(1).max(max).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
export const extensionLabelSchema = line(120)
/** What an extension does, in a line of the community catalog, or why it was blocked. */
export const extensionSummarySchema = line(160)
/** What a setting holds, and so how Studio asks for it and the server checks it (HAK-233). */
export const v1ExtensionConnectionSettingTypes = ['text', 'choice', 'number', 'toggle', 'address', 'choices', 'location', 'addresses'] as const
export type V1ExtensionConnectionSettingType = typeof v1ExtensionConnectionSettingTypes[number]
/** The longest value a text setting may take, such as a service's token. The same as a connection's credential. */
const settingTextMax = 4096
const settingOptionSchema = z.strictObject({
  value: z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value) && value.trim() === value),
  label: extensionLabelSchema.max(64),
})
/** A guide's step as plain, bold and linked words. */
export function readGuideStep(step: string) {
  const parts: { text: string; bold?: true; url?: string }[] = []
  let end = 0
  for (const match of step.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)) {
    if (match.index > end) parts.push({ text: step.slice(end, match.index) })
    parts.push(match[1] !== undefined ? { text: match[1], bold: true } : { text: match[2]!, url: match[3]! })
    end = match.index + match[0].length
  }
  if (end < step.length) parts.push({ text: step.slice(end) })
  return parts
}
/** How Studio asks for one address of an `addresses` setting (HAK-554). */
const guideStepsSchema = z.array(z.string().min(1).max(400).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
  .refine(text => readGuideStep(text).every(part => part.url !== undefined || !part.text.includes('](')), 'A link in a step is [words](https://…).')).max(6)
/** The box an address is pasted in: its label, such as "Secret address", and a line under it, such as who else can open it. */
const guideFieldSchema = { field: extensionLabelSchema.max(40).default('Address'), note: extensionLabelSchema.max(120).optional() }
const addressesSchema = z.strictObject({
  /** What one address is, for buttons and titles: "calendar" gives "Add a calendar". */
  item: extensionLabelSchema.max(24),
  /** Where to find the address, one tab per service. A step takes `**bold**` and `[links](https://example.com)`. */
  guides: z.array(z.strictObject({
    title: extensionLabelSchema.max(24),
    steps: guideStepsSchema.default([]),
    ...guideFieldSchema,
    /**
     * For calendars (HAK-557): Haku signs in to a CalDAV server and the Owner chooses from the calendars it has. With a
     * `server`, the guide asks for the sign-in; without one, only when the pasted address turns out to be a server.
     */
    account: z.strictObject({
      server: z.url({ protocol: /^https$/ }).max(200).optional(),
      /** What to call the account, such as "iCloud". The server's host without one. */
      title: extensionLabelSchema.max(40).optional(),
      username: extensionLabelSchema.max(40).default('Username'),
      password: extensionLabelSchema.max(40).default('Password'),
      note: extensionLabelSchema.max(120).optional(),
      /** Offers the account's task lists beside its calendars, for `ctx.readTasks` and `ctx.setTaskDone` (HAK-779). */
      tasks: z.boolean().optional(),
      /** What to say when the server refuses the sign-in, such as which password it wants. */
      refused: extensionLabelSchema.max(120).optional(),
    }).optional(),
    /** For a guide with a `server`: how to paste a link instead of signing in. */
    link: z.strictObject({ label: extensionLabelSchema.max(40), steps: guideStepsSchema.min(1), ...guideFieldSchema }).optional(),
  }).refine(guide => !guide.link || guide.account?.server, { path: ['link'], message: 'Only a guide that signs in to a server has a link instead.' })).min(1).max(6),
})
export function v1ExtensionConnectionSettingSchema() {
  return z.strictObject({
    key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
    label: extensionLabelSchema.max(64),
    /**
     * `text` by default. `choice` picks one of `options`; `number` is a number from `min` to `max` in steps of `step`,
     * shown with `unit`; `toggle` is on or off; `address` is a URL or `host:port` on the Owner's network; `addresses` is
     * a list of private links, stored encrypted and never returned.
     */
    type: z.enum(v1ExtensionConnectionSettingTypes).default('text'),
    /** The row's icon on the Settings tab: a Material Symbols Rounded name, such as `lightbulb`. Studio picks one by type without it. */
    icon: iconNameSchema.optional(),
    /** One line under the field, such as where to find the value. */
    help: extensionLabelSchema.max(200).optional(),
    /**
     * The card the field sits in on the integration's Settings tab (doc 12), such as "Bus stops". Fields with the same
     * section share a card, in the order declared. Without one, a field sits in a card with no title.
     */
    section: extensionLabelSchema.max(40).optional(),
    /** Shows the field only while another setting holds this value, such as a list of areas only for "Chosen areas". */
    visibleWhen: z.strictObject({ key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/), equals: z.union([z.string().max(64), z.boolean()]) }).optional(),
    /** For `choices` and `addresses`: the most items the Owner may add, 1 to 50, or 20 addresses. */
    maxItems: z.int().min(1).max(choicesMaxItems).optional(),
    /** For `choices`: Studio keeps the list in the order of its values, such as dates, instead of the Owner's own. */
    sorted: z.boolean().optional(),
    /** For `choices`: the search box's placeholder, such as "Add a bus stop by name or code". For `address`: an example. */
    placeholder: extensionLabelSchema.max(64).optional(),
    /** For `addresses`: what one is, and how to find it. */
    addresses: addressesSchema.optional(),
    /** For `location`: whether the Owner may choose None. On by default. */
    allowNone: z.boolean().optional(),
    /** Stored encrypted and never returned: a password field in Studio. Only for `text`. */
    secret: z.boolean().default(false),
    required: z.boolean().default(true),
    maxLength: z.int().min(1).max(settingTextMax).default(256),
    options: z.array(settingOptionSchema).min(2).max(32).optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    step: z.number().finite().positive().optional(),
    unit: extensionLabelSchema.max(16).optional(),
    /** The value Studio starts with: an option's value, a number, or true or false. */
    default: z.union([z.string().max(64), z.number().finite(), z.boolean()]).optional(),
  }).superRefine((setting, context) => {
    const issue = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    const type = setting.type
    if (setting.secret && type !== 'text') issue('secret', 'Only a text setting can be secret.')
    if (setting.maxItems !== undefined && type !== 'choices' && type !== 'addresses') issue('maxItems', 'Only a choices or addresses setting has maxItems.')
    if (setting.sorted !== undefined && type !== 'choices') issue('sorted', 'Only a choices setting is sorted.')
    if (setting.placeholder !== undefined && type !== 'choices' && type !== 'address') issue('placeholder', 'Only a choices or address setting has a placeholder.')
    if ((setting.addresses !== undefined) !== (type === 'addresses')) issue('addresses', type === 'addresses' ? 'Say what one address is and where to find it.' : 'Only an addresses setting has addresses.')
    if (type === 'addresses' && (setting.maxItems ?? 0) > addressesMaxItems) issue('maxItems', `At most ${addressesMaxItems} addresses.`)
    if ((type === 'choices' || type === 'addresses') && setting.maxItems === undefined) issue('maxItems', 'Say how many items the Owner may add.')
    if (setting.allowNone !== undefined && type !== 'location') issue('allowNone', 'Only a location setting has allowNone.')
    if ((setting.options !== undefined) !== (type === 'choice')) issue('options', type === 'choice' ? 'A choice lists its options.' : 'Only a choice has options.')
    if (type !== 'number') {
      for (const key of ['min', 'max', 'step', 'unit'] as const) if (setting[key] !== undefined) issue(key, `Only a number has ${key}.`)
    } else if (setting.min !== undefined && setting.max !== undefined && setting.min > setting.max) issue('max', 'max is less than min.')
    if (setting.options && new Set(setting.options.map(option => option.value)).size !== setting.options.length) issue('options', 'Give each option a distinct value.')
    if (setting.default !== undefined) {
      const fits = type === 'choice' ? setting.options?.some(option => option.value === setting.default)
        : type === 'number' ? typeof setting.default === 'number' && numberIssue(setting, setting.default) === undefined
          : type === 'toggle' ? typeof setting.default === 'boolean'
            : type === 'location' ? setting.default === 'household' || (setting.default === 'none' && setting.allowNone !== false) : false
      if (!fits) issue('default', ['text', 'address', 'choices', 'addresses'].includes(type) ? 'Only a choice, number, toggle or location has a default.' : `The default isn't a valid ${type} value.`)
    }
  })
}
type SettingRules = {
  type?: V1ExtensionConnectionSettingType; label: string; maxLength?: number; options?: { value: string }[]; min?: number; max?: number; step?: number
  default?: string | number | boolean; maxItems?: number; allowNone?: boolean
}
/** A setting's type. Manifests stored before HAK-233 have none, and mean `text`. */
export const connectionSettingType = (setting: { type?: V1ExtensionConnectionSettingType }): V1ExtensionConnectionSettingType => setting.type ?? 'text'
function numberIssue(setting: SettingRules, value: number) {
  if (setting.min !== undefined && value < setting.min) return `${setting.label} is at least ${setting.min}.`
  if (setting.max !== undefined && value > setting.max) return `${setting.label} is at most ${setting.max}.`
  if (setting.step !== undefined) {
    const steps = (value - (setting.min ?? 0)) / setting.step
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return `${setting.label} goes in steps of ${setting.step}.`
  }
  return undefined
}
/** Reads an address the Owner typed: a URL, or a bare `host[:port]`. Undefined when it isn't one. */
export function readSettingAddress(value: string) {
  const typed = value.trim()
  if (!typed || /\s/.test(typed)) return undefined
  const url = URL.parse(typed.includes('://') ? typed : `tcp://${typed}`)
  if (!url || !url.hostname || url.username || url.password || url.hash) return undefined
  return { url, scheme: typed.includes('://') ? url.protocol.slice(0, -1) : undefined }
}
/** A path on a server the Owner typed the address of. It can't lead to another host. */
const serverPathSchema = z.string().max(300).regex(/^\/(?![/\\])[^\s\\\p{Cc}]*$/u, 'Start with one slash, such as /account/keys.')
/**
 * An API key as the extension's sign-in (HAK-540): the secret setting that holds the key, and the page where the Owner
 * creates one, either on the web or on the server whose address they type in another setting.
 */
export const v1ExtensionApiKeySchema = z.strictObject({
  setting: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
  create: z.union([
    z.strictObject({ url: z.url({ protocol: /^https$/ }).max(500).refine(text => { const url = URL.parse(text); return !url?.username && !url?.password }) }),
    z.strictObject({ setting: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/), path: serverPathSchema }),
  ], 'Give an https url, or the address setting and a path on that server.').optional(),
})
/** Where to create a key, with what Studio needs to open the page: `scheme` is for an address typed without one. */
export const apiKeyCreateSchema = z.union([
  z.object({ url: z.url({ protocol: /^https$/ }).max(500) }),
  z.object({ setting: z.string().max(32), path: serverPathSchema, scheme: z.enum(['http', 'https']) }),
])
export type ApiKeyCreate = z.infer<typeof apiKeyCreateSchema>
/** The page where the Owner creates a key, or undefined until they typed the address it is on. */
export function apiKeyPage(create: ApiKeyCreate | null, values: Record<string, string | undefined>) {
  if (!create) return undefined
  if ('url' in create) return create.url
  const typed = readSettingAddress(values[create.setting] ?? '')
  if (!typed) return undefined
  const scheme = typed.scheme ?? create.scheme
  if (scheme !== 'http' && scheme !== 'https') return undefined
  return URL.parse(create.path, `${scheme}://${typed.url.host}`)?.href
}
/** The value Studio starts a setting with, as text, or an empty string. */
export function connectionSettingDefault(setting: SettingRules) {
  if (connectionSettingType(setting) === 'toggle') return String(setting.default ?? false)
  if (connectionSettingType(setting) === 'location') return JSON.stringify({ mode: setting.default ?? (setting.allowNone === false ? 'household' : 'none') })
  return setting.default === undefined ? '' : String(setting.default)
}
/**
 * Checks one non-empty value against its setting's type. Returns why it's wrong, or undefined. Values travel as
 * text: a number as decimal digits, a toggle as `true` or `false`.
 */
export function connectionSettingValueIssue(setting: SettingRules, value: string) {
  const type = connectionSettingType(setting)
  const longest = type === 'choices' || type === 'addresses' ? choicesValueBytes : type === 'location' ? 128 : setting.maxLength ?? 256
  if (value.length > longest || !v1ExtensionConnectionSettingValueSchema.safeParse(value).success) {
    return `${setting.label} is too long or has characters Haku can’t store.`
  }
  switch (type) {
    case 'choices': {
      const items = readChoices(value)
      if (!items) return `${setting.label} is a list of items.`
      if (items.length > (setting.maxItems ?? choicesMaxItems)) return `${setting.label} has at most ${setting.maxItems ?? choicesMaxItems} items.`
      return undefined
    }
    case 'addresses': {
      const items = readAddressEdits(value)
      const most = setting.maxItems ?? addressesMaxItems
      return !items ? `${setting.label} is a list of addresses.` : items.filter(item => item.kind === undefined).length > most ? `${setting.label} has at most ${most} items.` : undefined
    }
    case 'location': {
      const place = readLocation(value)
      if (!place) return `${setting.label} is None, the household location, or a latitude and longitude.`
      if (place.mode === 'none' && setting.allowNone === false) return `Choose a location for ${setting.label}.`
      return undefined
    }
    case 'choice': return setting.options?.some(option => option.value === value) ? undefined : `Choose one of the options for ${setting.label}.`
    case 'number': return /^-?\d+(\.\d+)?$/.test(value) ? numberIssue(setting, Number(value)) : `${setting.label} is a number.`
    case 'toggle': return value === 'true' || value === 'false' ? undefined : `${setting.label} is on or off.`
    case 'address': return readSettingAddress(value) ? undefined : `Enter ${setting.label} as an address, such as <device-ip>:8080 or https://nas.local.`
    default: return undefined
  }
}
/**
 * A checked value as a runtime module sees it: a number for `number`, a boolean for `toggle`, a list of items for
 * `choices`, a list without the links for `addresses`, and text otherwise. A `location` is read with `readLocation`, because the host applies the location grant.
 */
export function parseConnectionSettingValue(setting: { type?: V1ExtensionConnectionSettingType }, value: string) {
  const type = connectionSettingType(setting)
  return type === 'number' ? Number(value) : type === 'toggle' ? value === 'true' : type === 'choices' ? readChoices(value) ?? []
    : type === 'addresses' ? shownAddresses(value) : value
}
/** The most items a `choices` setting holds, and the most characters its stored value takes. */
export const choicesMaxItems = 50
const choicesValueBytes = 16_384
const choiceText = (max: number) => z.string().min(1).max(max).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text) && text.trim() === text)
/** The longest short code of a `choices` item. */
export const choiceCodeMax = 12
/** One item of a `choices` setting: the value the module gets, and the label, detail and short code Studio shows. */
export const settingChoiceSchema = z.strictObject({
  value: choiceText(64), label: choiceText(120), detail: choiceText(120).optional(), code: choiceText(choiceCodeMax).optional(),
})
export type V1SettingChoice = z.infer<typeof settingChoiceSchema>
/** A `choices` value, a JSON list of items with distinct values, or undefined when it isn't one. */
export function readChoices(value: string): V1SettingChoice[] | undefined {
  let parsed: unknown
  try { parsed = JSON.parse(value) } catch { return undefined }
  const list = z.array(settingChoiceSchema).max(choicesMaxItems).safeParse(parsed)
  if (!list.success || new Set(list.data.map(item => item.value)).size !== list.data.length) return undefined
  return list.data
}
/** The most links an `addresses` setting holds. */
export const addressesMaxItems = 20
const addressIdSchema = z.string().regex(/^[a-z0-9]{1,16}$/)
const addressUrl = z.string().min(1).max(2000)
/**
 * One link as the server keeps it. A link with an `account` is a calendar on that account's server, or with `tasks` the
 * task list there (HAK-779).
 */
const savedAddressSchema = z.object({
  id: addressIdSchema, label: choiceText(120), url: addressUrl,
  account: addressIdSchema.optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), tasks: z.literal(true).optional(),
})
/** One sign-in as the server keeps it (HAK-557), in the same list. `url` is where the account's calendars are. */
const accountUsername = z.string().min(1).max(254).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
const accountPassword = z.string().min(1).max(256).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
const savedAccountSchema = z.object({
  kind: z.literal('account'), id: addressIdSchema, label: choiceText(120), url: addressUrl, username: accountUsername, password: accountPassword,
})
/** One link as the server keeps it. The `url` is a secret: only the server's own requests use it. */
export type V1SavedAddress = z.infer<typeof savedAddressSchema>
export type V1SavedAddressAccount = z.infer<typeof savedAccountSchema>
/** One link as Studio and the module see it. */
export type V1ShownAddress = { id: string; label: string; host: string; account?: string; color?: string; tasks?: true }
/** One sign-in as Studio sees it. A module only sees its calendars. */
export type V1ShownAddressAccount = { id: string; label: string; host: string; username: string }
/**
 * One link as the Owner saves it: a new one has a `url`; a saved one has its `id`, with a `url` only to replace the
 * link. A `host` from what Studio was shown is ignored.
 */
const addressEditSchema = savedAddressSchema.partial().extend({ kind: z.undefined().optional() })
/** One sign-in as the Owner saves it: a saved one needs only its `id`, with a `password` to replace the old one. */
const accountEditSchema = savedAccountSchema.partial().required({ kind: true, id: true })
function readList<T>(item: z.ZodType<T>, value: string): T[] | undefined {
  try { return z.array(item).max(choicesMaxItems).safeParse(JSON.parse(value)).data } catch { return undefined }
}
const readSaved = (value: string) => readList(z.union([savedAccountSchema, savedAddressSchema]), value) ?? []
export const readAddresses = (value: string) => readSaved(value).filter((item): item is V1SavedAddress => !('kind' in item))
export const readAddressAccounts = (value: string) => readSaved(value).filter((item): item is V1SavedAddressAccount => 'kind' in item)
export const readAddressEdits = (value: string) => readList(z.union([accountEditSchema, addressEditSchema]), value)
const hostOf = (url: string) => URL.parse(url)?.host ?? ''
/** A stored `addresses` value without its links and sign-ins. */
export const shownAddresses = (value: string): V1ShownAddress[] =>
  readAddresses(value).map(({ id, label, url, account, color, tasks }) => ({ id, label, host: hostOf(url), ...account ? { account } : {}, ...color ? { color } : {}, ...tasks ? { tasks } : {} }))
/** The sign-ins in a stored `addresses` value, without their passwords. */
export const shownAddressAccounts = (value: string): V1ShownAddressAccount[] =>
  readAddressAccounts(value).map(({ id, label, url, username }) => ({ id, label, host: hostOf(url), username }))
/** The link in what the Owner pasted, or undefined when it isn't one. `webcal` is how calendar apps write https. */
export function readSecretAddress(pasted: string) {
  const text = pasted.trim()
  if (!text || /\s/.test(text)) return undefined
  const url = URL.parse(text.includes('://') ? text.replace(/^webcals?:/i, 'https:') : `https://${text}`)
  if (!url?.hostname || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined
  url.hash = ''
  return url
}
const locationValueSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('none') }),
  z.strictObject({ mode: z.literal('household') }),
  z.strictObject({ mode: z.literal('custom'), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
])
export type V1LocationSettingValue = z.infer<typeof locationValueSchema>
/** A `location` value: `{"mode":"none"}`, `{"mode":"household"}` or `{"mode":"custom","latitude":…,"longitude":…}`. */
export function readLocation(value: string): V1LocationSettingValue | undefined {
  try { return locationValueSchema.safeParse(JSON.parse(value)).data } catch { return undefined }
}
/** The most settings an extension declares. */
export const connectionSettingsMax = 24
/** The most widgets, the most complications and the most capabilities in one release. */
export const extensionPartsMax = 24
const distinctKeys = (settings: { key: string }[]) => new Set(settings.map(setting => setting.key)).size === settings.length
/** The scheme of an address typed without one: the first of http and https that the module uses there. */
export const apiKeyScheme = (local: { setting: string; protocols: string[] }[], setting: string) =>
  local.find(device => device.setting === setting)?.protocols.find(protocol => protocol === 'http' || protocol === 'https') as 'http' | 'https' | undefined
/** One value an Owner enters for an extension, as the manifest's `connection.settings` declares it. */
export const v1ExtensionConnectionSettingValueSchema = z.string().max(choicesValueBytes).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
export type V1ExtensionConnectionSetting = z.infer<ReturnType<typeof v1ExtensionConnectionSettingSchema>>
const artifact = z.strictObject({
  path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.json$/),
  sha256: extensionDigestSchema,
})
const imageArtifact = z.strictObject({
  path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.(?:png|webp)$/),
  sha256: extensionDigestSchema,
})
/** The side in pixels of an extension's square icon file, and the most bytes it may have. */
export const extensionIconPixels = 512
export const extensionIconMaxBytes = 256 * 1024
const iconArtifact = z.strictObject({
  path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.png$/),
  sha256: extensionDigestSchema,
})
export const extensionCreditSchema = z.strictObject({
  label: extensionLabelSchema.max(40), url: z.url({ protocol: /^https$/ }).max(200),
})
export const v1ExtensionManifestSchema = z.strictObject({
  formatVersion: z.literal(1),
  id: extensionIdSchema,
  title: extensionLabelSchema,
  /** One line on what the extension brings, for its Add integration card, such as "Next buses at the stops you choose." */
  description: extensionSummarySchema.optional(),
  /** The card's icon: a Material Symbols Rounded name, such as `directions_bus`. */
  icon: iconNameSchema.optional(),
  /** The extension's own icon, a square PNG (HAK-592). Studio shows it in place of `icon`, from a copy the server draws. */
  iconFile: iconArtifact.optional(),
  /** A service whose terms ask to be credited, linked on the connection's page. */
  credit: extensionCreditSchema.optional(),
  repository: extensionRepositorySchema,
  version: extensionVersionSchema,
  compatibility: z.strictObject({
    serverMajor: z.literal(1),
    /** The oldest Haku the release works on (HAK-604). An older one refuses it, and a newer one ignores settings it doesn't know. */
    haku: hakuVersionSchema.optional(),
  }),
  /** The haku-sdk version that built the release. For information: Haku doesn't check it. */
  sdk: extensionVersionSchema.optional(),
  widgets: z.array(artifact).max(extensionPartsMax),
  /** Small readings for the places on Full Pages (doc 39). */
  complications: z.array(artifact).max(extensionPartsMax).optional(),
  /** Capability definitions (ADR-031) the extension adds; each name starts with the extension id. */
  capabilities: z.array(artifact).max(extensionPartsMax).optional(),
  /**
   * The icons the extension adds (doc 34): an icons.json that haku-sdk builds from SVG files. Any widget may use them,
   * as `<extension id>:<icon>`.
   */
  icons: artifact.optional(),
  /**
   * Pictures for the extension's own widgets (HAK-840), by name: a PNG or WebP, and a version for dark screens when it
   * has one. They keep their colours, and no other widget may show them.
   */
  images: z.record(z.string().regex(localIconNamePattern), z.strictObject({ file: imageArtifact, dark: imageArtifact.optional() }))
    .refine(images => Object.keys(images).length <= extensionImageLimits.images, `At most ${extensionImageLimits.images} images.`).optional(),
  /**
   * What a connection to this extension gives its module: the household location, and the values of
   * the settings the Owner fills in when adding the connection, such as a service's API key. Secret values are stored
   * encrypted, like a connection's token, and never shown again.
   */
  connection: z.strictObject({
    household: z.boolean().optional(),
    settings: z.array(v1ExtensionConnectionSettingSchema()).max(connectionSettingsMax).optional(),
    /** The connection signs in with an API key, held in one of `settings`. */
    apiKey: v1ExtensionApiKeySchema.optional(),
  }).refine(connection => distinctKeys(connection.settings ?? []), { path: ['settings'], message: 'Give each setting a distinct key.' }).optional(),
  /** A module Haku runs in its sandbox (ADR-041), and what it may reach. */
  runtime: v1ExtensionRuntimeSchema.optional(),
}).superRefine((manifest, context) => {
  const { runtime } = manifest
  const declaredSettings = manifest.connection?.settings ?? []
  declaredSettings.forEach((setting, index) => {
    const path = ['connection', 'settings', index]
    if (setting.visibleWhen && !declaredSettings.some(other => other.key === setting.visibleWhen!.key && other !== setting)) {
      context.addIssue({ code: 'custom', path: [...path, 'visibleWhen'], message: `Declare ${setting.visibleWhen.key} to show this field only for its value.` })
    }
    // A list from search and a location need extension code: the module answers searches and reads the location.
    if ((setting.type === 'choices' || setting.type === 'location' || setting.type === 'addresses') && !runtime) {
      context.addIssue({ code: 'custom', path: [...path, 'type'], message: `A ${setting.type} setting needs a runtime module.` })
    }
    if (setting.type === 'addresses' && runtime && !runtime.addresses.some(entry => entry.setting === setting.key)) {
      context.addIssue({ code: 'custom', path: [...path, 'type'], message: `Declare ${setting.key} in runtime.addresses, with why the extension reads them.` })
    }
    if (setting.type === 'location' && runtime && !runtime.location) {
      context.addIssue({ code: 'custom', path: [...path, 'type'], message: 'A location setting is location data: declare runtime.location and connection.household.' })
    }
  })
  const apiKey = manifest.connection?.apiKey
  if (!runtime) {
    if (apiKey) context.addIssue({ code: 'custom', path: ['connection', 'apiKey'], message: 'An API key needs a runtime module, which uses it.' })
    return
  }
  const settings = new Map((manifest.connection?.settings ?? []).map(setting => [setting.key, setting]))
  if (apiKey) {
    const refuse = (path: string[], message: string) => context.addIssue({ code: 'custom', path: ['connection', 'apiKey', ...path], message })
    const key = settings.get(apiKey.setting)
    // An optional key adds to what the module does without one.
    if (!key?.secret) refuse(['setting'], `Declare ${apiKey.setting} in connection.settings as a secret.`)
    else if (!runtime.sendTo[apiKey.setting]?.length) refuse(['setting'], `Say in runtime.sendTo where ${apiKey.setting} may go.`)
    if (apiKey.create && 'path' in apiKey.create && !apiKeyScheme(runtime.local, apiKey.create.setting)) {
      refuse(['create', 'setting'], `${apiKey.create.setting} is not a runtime.local address the module reaches over http or https.`)
    }
  }
  const issue = (path: (string | number)[], message: string) => context.addIssue({ code: 'custom', path: ['runtime', ...path], message })
  runtime.local.forEach((device, index) => {
    const setting = settings.get(device.setting)
    if (!setting) issue(['local', index, 'setting'], `Declare ${device.setting} in connection.settings, where the Owner types the address.`)
    else if (setting.secret) issue(['local', index, 'setting'], `${device.setting} holds an address, so it can't be secret.`)
    else if (!['text', 'address'].includes(connectionSettingType(setting))) issue(['local', index, 'setting'], `${device.setting} holds an address, so make it an address setting.`)
  })
  runtime.addresses.forEach((entry, index) => {
    if (settings.get(entry.setting)?.type !== 'addresses') issue(['addresses', index, 'setting'], `Declare ${entry.setting} in connection.settings as an addresses setting.`)
  })
  for (const key of Object.keys(runtime.sendTo)) {
    if (!settings.get(key)?.secret) issue(['sendTo', key], `${key} is not a secret setting in connection.settings.`)
  }
  if (runtime.location && !manifest.connection?.household) issue(['location'], 'Set connection.household to ask for the household location.')
  if (!runtime.location && manifest.connection?.household) issue(['location'], 'Say how precise the household location must be, and why.')
  const sendTo = Object.entries(runtime.sendTo).map(([key, list]) => [key, list, ['sendTo', key]] as [string, string[], (string | number)[]])
  for (const found of runtimeIssues(runtime.network, runtime.local, sendTo)) issue(found.path, found.message)
  const declared = (manifest.connection?.settings ?? []).map(setting => ({ key: setting.key, secret: setting.secret, sendTo: runtime.sendTo[setting.key] }))
  for (const found of runtimeOAuthIssues(runtime.oauth, runtime.network, runtime.local, declared)) issue(found.path, found.message)
})
export const v1ExtensionCatalogSchema = z.strictObject({
  formatVersion: z.literal(1),
  repositories: z.array(z.strictObject({
    repository: extensionRepositorySchema,
    title: extensionLabelSchema,
    version: extensionVersionSchema,
    /** The commit the version's tag pointed at when the catalog reviewed it, and its manifest's SHA-256 (HAK-401). */
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    manifestDigest: extensionDigestSchema,
  })).max(100),
})

/**
 * The community catalog's index (HAK-763): extensions other people make and support, checked automatically. Unlike the
 * official catalog's, it may gain fields without breaking servers already out: unknown ones are ignored.
 */
export const v1CommunityCatalogSchema = z.object({
  formatVersion: z.literal(1),
  extensions: z.array(z.object({
    repository: extensionRepositorySchema,
    title: extensionLabelSchema,
    /** Who makes it, as shown in Studio. */
    author: extensionLabelSchema,
    description: extensionSummarySchema,
    version: extensionVersionSchema,
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    manifestDigest: extensionDigestSchema,
  })).max(500),
  /** Releases found harmful (HAK-764): servers stop them where they are installed. Without `versions`, every one. */
  blocked: z.array(z.object({
    repository: extensionRepositorySchema,
    versions: z.array(extensionVersionSchema).min(1).max(100).optional(),
    reason: extensionSummarySchema,
  })).max(500).default([]),
})

export type V1ExtensionManifest = z.infer<typeof v1ExtensionManifestSchema>
