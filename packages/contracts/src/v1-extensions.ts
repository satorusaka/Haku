import { z } from 'zod'
import { iconNameSchema, localIconNamePattern } from './icons.ts'
import { extensionImageLimits } from './extension-images.ts'
import { addDays, isCivilDate } from './widgets/calendar.ts'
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
const fieldTypes = ['text', 'choice', 'number', 'toggle', 'date', 'dateRange', 'time', 'timeRange', 'duration', 'color'] as const
export const v1ExtensionConnectionSettingTypes = [...fieldTypes, 'address', 'choices', 'list', 'location', 'addresses'] as const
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
const settingKeySchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/)
/** The earliest or latest day of a date: a fixed one, today in the household, or a number of days from today. */
const dateLimitSchema = z.union([z.literal('today'), z.string().refine(isCivilDate, 'Give a date, such as 2027-02-12.'), z.strictObject({ days: z.int().min(-36_600).max(36_600) })])
export type V1SettingDateLimit = z.infer<typeof dateLimitSchema>
/** A date limit as a day. */
export const dateLimit = (limit: V1SettingDateLimit, today: string) => limit === 'today' ? today : typeof limit === 'string' ? limit : addDays(today, limit.days)
/** What a setting and a field of a form have in common. */
const inputShape = {
  key: settingKeySchema,
  label: extensionLabelSchema.max(64),
  /** One line under the field, such as where to find the value. */
  help: extensionLabelSchema.max(200).optional(),
  /** Shows the field only while another one holds this value, such as a list of areas only for "Chosen areas". A hidden field isn't asked for. */
  visibleWhen: z.strictObject({ key: settingKeySchema, equals: z.union([z.string().max(64), z.boolean()]) }).optional(),
  /** What an empty field shows: an example, or for `choices` the search box's words, such as "Add a bus stop by name or code". */
  placeholder: extensionLabelSchema.max(64).optional(),
  required: z.boolean().default(true),
  maxLength: z.int().min(1).max(settingTextMax).default(256),
  /** For `text`: a box for several lines. */
  multiline: z.boolean().optional(),
  options: z.array(settingOptionSchema).min(2).max(32).optional(),
  /** For `choice`: the Owner may pick several of the options. */
  multiple: z.boolean().optional(),
  /** For `choice`: the Owner finds the one they want in the service, and the module answers the search. */
  search: z.boolean().optional(),
  /** The least and most: numbers, minutes for `duration`, or days for `date` and `dateRange`. */
  min: z.union([z.number().finite(), dateLimitSchema]).optional(),
  max: z.union([z.number().finite(), dateLimitSchema]).optional(),
  step: z.number().finite().positive().optional(),
  unit: extensionLabelSchema.max(16).optional(),
  /** For a `number` with `min` and `max`: a slider. */
  slider: z.boolean().optional(),
  /** The value Studio starts with: an option's value or several, a number, true or false, a time, a time range or a colour. */
  default: z.union([z.string().max(64), z.number().finite(), z.boolean(), z.array(z.string().max(64)).max(32), z.strictObject({ start: z.string().max(5), end: z.string().max(5) })]).optional(),
}
const noDefault: readonly string[] = ['text', 'address', 'choices', 'list', 'addresses', 'date', 'dateRange']
/** What goes together in a setting or a field. */
function inputIssues(setting: SettingRules & { search?: boolean; placeholder?: string; unit?: string; secret?: boolean }, issue: (path: string, message: string) => void) {
  const type = connectionSettingType(setting)
  if (setting.placeholder !== undefined && type !== 'text' && type !== 'choices' && type !== 'address' && !setting.search) issue('placeholder', 'Only text, an address or a search has a placeholder.')
  if (setting.search !== undefined && type !== 'choice') issue('search', 'Only a choice has search.')
  if (setting.multiline !== undefined && (type !== 'text' || setting.secret)) issue('multiline', 'Only plain text is multiline.')
  if (setting.multiple !== undefined && (type !== 'choice' || setting.search)) issue('multiple', 'Only a choice from options is multiple.')
  if ((setting.options !== undefined) !== (type === 'choice' && !setting.search)) issue('options', type === 'choice' && !setting.search ? 'A choice lists its options.' : 'Only a choice without a search has options.')
  if (setting.options && new Set(setting.options.map(option => option.value)).size !== setting.options.length) issue('options', 'Give each option a distinct value.')
  const { min, max } = setting
  if (type === 'number' || type === 'duration') {
    for (const key of ['min', 'max'] as const) if (setting[key] !== undefined && typeof setting[key] !== 'number') issue(key, `${key} is a number.`)
    if (typeof min === 'number' && typeof max === 'number' && min > max) issue('max', 'max is less than min.')
  } else if (type === 'date' || type === 'dateRange') {
    for (const key of ['min', 'max'] as const) if (typeof setting[key] === 'number') issue(key, `${key} is a date, 'today' or { days }.`)
    // A fixed day and one that moves with today can't be compared.
    const fixed = (limit: unknown) => typeof limit === 'string' && limit !== 'today'
    if (min !== undefined && max !== undefined && typeof min !== 'number' && typeof max !== 'number' && fixed(min) === fixed(max)
      && dateLimit(min, '2000-01-01') > dateLimit(max, '2000-01-01')) issue('max', 'max is before min.')
  } else for (const key of ['min', 'max'] as const) if (setting[key] !== undefined) issue(key, `Only a number, duration or date has ${key}.`)
  if (setting.step !== undefined && type !== 'number' && type !== 'duration') issue('step', 'Only a number or duration has step.')
  if (setting.unit !== undefined && type !== 'number') issue('unit', 'Only a number has unit.')
  if (setting.slider !== undefined && (type !== 'number' || min === undefined || max === undefined)) issue('slider', 'A slider is a number with min and max.')
  if (setting.default === undefined) return
  const value = setting.default
  const fits = type === 'choice' ? setting.multiple ? Array.isArray(value) : typeof value === 'string' && !setting.search
    : type === 'number' || type === 'duration' ? typeof value === 'number' : type === 'toggle' ? typeof value === 'boolean'
      : type === 'location' ? value === 'household' || (value === 'none' && setting.allowNone !== false)
        : type === 'timeRange' ? typeof value === 'object' && !Array.isArray(value) : (type === 'time' || type === 'color') && typeof value === 'string'
  if (!fits || (type !== 'location' && connectionSettingValueIssue(setting, connectionSettingDefault(setting)) !== undefined)) {
    issue('default', noDefault.includes(type) ? `A ${type} setting has no default.` : `The default isn't a valid ${type} value.`)
  }
}
/** Adds an issue for each `visibleWhen` that names no other field of the same form. */
function conditionIssues(fields: { key: string; visibleWhen?: { key: string } }[], issue: (index: number, message: string) => void) {
  fields.forEach((field, index) => {
    if (field.visibleWhen && !fields.some(other => other.key === field.visibleWhen!.key && other !== field)) issue(index, `Declare ${field.visibleWhen.key} to show this field only for its value.`)
  })
}
/** The most fields in the form of a list's item. */
const settingFieldsMax = 6
/** A field in the form that adds to a list (HAK-842), declared as a setting is. */
export const v1ExtensionSettingFieldSchema = z.strictObject({
  ...inputShape,
  key: settingKeySchema.refine(key => key !== 'id', 'Haku gives each item its id, so name this field something else.'),
  type: z.enum(fieldTypes).default('text'),
}).superRefine((field, context) => inputIssues(field, (path, message) => context.addIssue({ code: 'custom', path: [path], message })))
export type V1ExtensionSettingField = z.infer<typeof v1ExtensionSettingFieldSchema>
const settingFieldsSchema = z.array(v1ExtensionSettingFieldSchema).min(1).max(settingFieldsMax)
/** One way to fill in what a list is searched with, such as by flight number or by route. */
const settingFormSchema = z.strictObject({
  key: settingKeySchema,
  /** Its tab. */
  label: extensionLabelSchema.max(24),
  fields: settingFieldsSchema,
  /** Two fields of one kind with a button that swaps them, such as from and to. */
  swap: z.tuple([settingKeySchema, settingKeySchema]).optional(),
})
export function v1ExtensionConnectionSettingSchema() {
  return z.strictObject({
    ...inputShape,
    /**
     * `text` by default. `choice` picks one of `options`, several with `multiple`, or one found in the service with
     * `search`; `number` is a number from `min` to `max` in steps of `step`, shown with `unit`; `duration` is a number
     * of minutes; `toggle` is on or off; `address` is a URL or `host:port` on the Owner's network; `choices` is a list
     * of what the Owner found in the service; `list` is a list of small forms; `addresses` is a list of private links,
     * stored encrypted and never returned.
     */
    type: z.enum(v1ExtensionConnectionSettingTypes).default('text'),
    /** The row's icon on the Settings tab: a Material Symbols Rounded name, such as `lightbulb`. Studio picks one by type without it. */
    icon: iconNameSchema.optional(),
    /**
     * The card the field sits in on the integration's Settings tab (doc 12), such as "Bus stops". Fields with the same
     * section share a card, in the order declared. Without one, a field sits in a card with no title.
     */
    section: extensionLabelSchema.max(40).optional(),
    /** For `choices`, `list` and `addresses`: the most items the Owner may add, 1 to 50, or 20 addresses. */
    maxItems: z.int().min(1).max(choicesMaxItems).optional(),
    /** For `choices`: Studio keeps the list in the order of its values, such as dates, instead of the Owner's own. */
    sorted: z.boolean().optional(),
    /** What one item of a list with `fields` is, for its buttons: "flight" gives "Add a flight". */
    item: extensionLabelSchema.max(24).optional(),
    /** For `choices`: a form to search with, instead of one box. For `list`: the form each item is. */
    fields: settingFieldsSchema.optional(),
    /** For `choices`: several forms to search with, as tabs, instead of `fields`. */
    forms: z.array(settingFormSchema).min(1).max(4).optional(),
    /** For `choices` with a form: `auto` searches as soon as the form is filled in, without a Find button. */
    find: z.literal('auto').optional(),
    /** For `addresses`: what one is, and how to find it. */
    addresses: addressesSchema.optional(),
    /** For `location`: whether the Owner may choose None. On by default. */
    allowNone: z.boolean().optional(),
    /** Stored encrypted and never returned: a password field in Studio. Only for `text`. */
    secret: z.boolean().default(false),
  }).superRefine((setting, context) => {
    const issue = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    const type = setting.type
    const list = type === 'choices' || type === 'list' || type === 'addresses'
    if (setting.secret && type !== 'text') issue('secret', 'Only a text setting can be secret.')
    if (setting.maxItems !== undefined && !list) issue('maxItems', 'Only a choices, list or addresses setting has maxItems.')
    if (setting.sorted !== undefined && type !== 'choices') issue('sorted', 'Only a choices setting is sorted.')
    if ((setting.addresses !== undefined) !== (type === 'addresses')) issue('addresses', type === 'addresses' ? 'Say what one address is and where to find it.' : 'Only an addresses setting has addresses.')
    if (type === 'addresses' && (setting.maxItems ?? 0) > addressesMaxItems) issue('maxItems', `At most ${addressesMaxItems} addresses.`)
    if (list && setting.maxItems === undefined) issue('maxItems', 'Say how many items the Owner may add.')
    if (setting.allowNone !== undefined && type !== 'location') issue('allowNone', 'Only a location setting has allowNone.')
    if (setting.fields !== undefined && type !== 'choices' && type !== 'list') issue('fields', 'Only a choices or list setting has fields.')
    if (type === 'list' && !setting.fields) issue('fields', 'Say which fields an item has.')
    if (setting.forms !== undefined && (type !== 'choices' || setting.fields)) issue('forms', type === 'choices' ? 'Give fields or forms, not both.' : 'Only a choices setting has forms.')
    if (setting.forms && !distinctKeys(setting.forms)) issue('forms', 'Give each form a distinct key.')
    const hasForm = setting.fields !== undefined || setting.forms !== undefined
    if (setting.find !== undefined && (type !== 'choices' || !hasForm)) issue('find', 'Only a choices setting with fields or forms has find.')
    if ((setting.item !== undefined) !== hasForm) issue('item', hasForm ? 'Say what one item is, such as flight.' : 'Only a list with fields or forms has item.')
    const fieldsIssues = (fields: V1ExtensionSettingField[], path: (string | number)[]) => {
      if (!distinctKeys(fields)) context.addIssue({ code: 'custom', path, message: 'Give each field a distinct key.' })
      conditionIssues(fields, (index, message) => context.addIssue({ code: 'custom', path: [...path, index, 'visibleWhen'], message }))
    }
    fieldsIssues(setting.fields ?? [], ['fields'])
    setting.forms?.forEach(({ fields, swap }, index) => {
      fieldsIssues(fields, ['forms', index, 'fields'])
      if (!swap) return
      const [one, other] = swap.map(key => fields.find(field => field.key === key))
      if (!one || !other || one === other || one.type !== other.type || one.search !== other.search) context.addIssue({ code: 'custom', path: ['forms', index, 'swap'], message: 'Name two fields of this form that hold the same kind of value.' })
    })
    if (setting.required && (setting.search || hasForm)) issue('required', 'The Owner fills this in once connected, so add required: false.')
    inputIssues(setting, issue)
  })
}
type SettingRules = {
  type?: V1ExtensionConnectionSettingType; label: string; maxLength?: number; multiline?: boolean; options?: { value: string }[]; multiple?: boolean; search?: boolean
  min?: number | V1SettingDateLimit; max?: number | V1SettingDateLimit; step?: number; slider?: boolean
  default?: string | number | boolean | string[] | { start: string; end: string }; maxItems?: number; allowNone?: boolean; fields?: FieldRules[]
  forms?: { key: string; fields: FieldRules[] }[]
}
type FieldRules = SettingRules & { key: string; required?: boolean; visibleWhen?: { key: string; equals: string | boolean } }
/** A setting's type. Manifests stored before HAK-233 have none, and mean `text`. */
export const connectionSettingType = (setting: { type?: V1ExtensionConnectionSettingType }): V1ExtensionConnectionSettingType => setting.type ?? 'text'
function numberIssue(setting: SettingRules, value: number, unit = '') {
  const min = typeof setting.min === 'number' ? setting.min : undefined
  if (min !== undefined && value < min) return `${setting.label} is at least ${min}${unit}.`
  if (typeof setting.max === 'number' && value > setting.max) return `${setting.label} is at most ${setting.max}${unit}.`
  if (setting.step !== undefined) {
    const steps = (value - (min ?? 0)) / setting.step
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return `${setting.label} goes in steps of ${setting.step}${unit}.`
  }
  return undefined
}
/** Why a day or a range of days is outside the setting's limits. */
function dateIssue(setting: SettingRules, start: string, end: string, today: string) {
  const min = setting.min === undefined || typeof setting.min === 'number' ? undefined : dateLimit(setting.min, today)
  const max = setting.max === undefined || typeof setting.max === 'number' ? undefined : dateLimit(setting.max, today)
  if (min !== undefined && start < min) return `${setting.label} is on or after ${min}.`
  return max !== undefined && end > max ? `${setting.label} is on or before ${max}.` : undefined
}
const isTime = (value: string | undefined): value is string => value !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
/** A `dateRange` or `timeRange` value, written `start/end`, or undefined when it isn't one. A date range includes its last day, and a time range may cross midnight. */
export function readSettingRange(type: 'dateRange' | 'timeRange', value: string): { start: string; end: string } | undefined {
  const [start, end, more] = value.split('/')
  if (more !== undefined || start === undefined || end === undefined) return undefined
  const good = type === 'dateRange' ? isCivilDate(start) && isCivilDate(end) && start <= end : isTime(start) && isTime(end) && start !== end
  return good ? { start, end } : undefined
}
/** The values of a `choice` with `multiple`, or undefined when it isn't a list of distinct ones. */
export function readPicked(value: string): string[] | undefined {
  let parsed: unknown
  try { parsed = JSON.parse(value) } catch { return undefined }
  return Array.isArray(parsed) && parsed.every(item => typeof item === 'string') && new Set(parsed).size === parsed.length ? parsed as string[] : undefined
}
/** The item a `choice` with `search` holds, or undefined when it isn't one. */
export function readFound(value: string): V1SettingChoice | undefined {
  try { return settingChoiceSchema.safeParse(JSON.parse(value)).data } catch { return undefined }
}
const listItemSchema = z.strictObject({ id: z.string().regex(/^[a-z0-9]{1,16}$/), fields: z.record(settingKeySchema, z.string().max(settingTextMax)) })
/** One item of a `list` setting: the values of its form, as text, under an id that stays when they change. */
export type V1SettingListItem = z.infer<typeof listItemSchema>
/** A `list` value, a JSON list of items with distinct ids, or undefined when it isn't one. */
export function readListItems(value: string): V1SettingListItem[] | undefined {
  let parsed: unknown
  try { parsed = JSON.parse(value) } catch { return undefined }
  const list = z.array(listItemSchema).max(choicesMaxItems).safeParse(parsed)
  return list.success && new Set(list.data.map(item => item.id)).size === list.data.length ? list.data : undefined
}
/** The settings or fields that show, by their `visibleWhen`. `values` are as text; one left out holds its default. */
export function visibleSettings<Setting extends FieldRules>(declared: readonly Setting[], values: Record<string, string | undefined>): Setting[] {
  const shows = (setting: Setting, asking: readonly Setting[]): boolean => {
    if (!setting.visibleWhen) return true
    const other = declared.find(item => item.key === setting.visibleWhen!.key)
    return !!other && !asking.includes(other) && shows(other, [...asking, other])
      && (values[other.key] || connectionSettingDefault(other)) === String(setting.visibleWhen.equals)
  }
  return declared.filter(setting => shows(setting, [setting]))
}
/** What is known while a value is checked: date limits hold only with `today`, and only for what differs from `stored`, because a saved date may pass. */
type CheckContext = { today?: string; stored?: string }
/** What is wrong with one setting's or field's value, an empty one included, or undefined when it can be saved. */
export function settingProblem(setting: FieldRules, value: string, context: CheckContext = {}) {
  const text = value.trim()
  if (text && !((setting.multiple || setting.type === 'list') && text === '[]')) return connectionSettingValueIssue(setting, text, context)
  if (setting.required === false) return undefined
  const type = connectionSettingType(setting)
  if (type === 'date' || type === 'dateRange') return type === 'date' ? 'Choose a date.' : 'Choose dates.'
  return ['text', 'address', 'addresses', 'number', 'duration'].includes(type) ? `Enter ${setting.label}.` : `Choose ${setting.label}.`
}
/** What is wrong with a form's values, field by field. Fields that don't show aren't asked for. */
export function settingFieldIssues(fields: readonly FieldRules[], values: Record<string, string>, { today, stored }: { today?: string; stored?: Record<string, string> } = {}) {
  const issues: { key: string; message: string }[] = Object.keys(values).filter(key => !fields.some(field => field.key === key)).map(key => ({ key, message: `There is no field ${key}.` }))
  for (const field of visibleSettings(fields, values)) {
    const message = settingProblem(field, values[field.key]?.trim() || connectionSettingDefault(field), { today, stored: stored?.[field.key] })
    if (message) issues.push({ key: field.key, message })
  }
  return issues
}
/** A form's checked values as the module gets them, with null for a field that is empty or doesn't show. */
export function parseSettingFields(fields: readonly FieldRules[], values: Record<string, string>) {
  const shown = visibleSettings(fields, values)
  return Object.fromEntries(fields.map(field => {
    const value = shown.includes(field) ? values[field.key]?.trim() || connectionSettingDefault(field) : ''
    return [field.key, value ? parseConnectionSettingValue(field, value) : null]
  }))
}
/** The form of a list a search is for: the named one of `forms`, or its `fields`. Undefined when there is no such form. */
export const settingForm = <Field>(setting: { fields?: Field[]; forms?: { key: string; fields: Field[] }[] }, form: string | null) =>
  setting.forms ? setting.forms.find(({ key }) => key === form)?.fields : form === null ? setting.fields ?? [] : undefined
/** What a module's `options` is asked: the text typed in a search box, or the values of a form. `field` names the form's field the box is for. */
export type V1SettingSearch = { query: string; form: string | null; field: string | null; fields: Record<string, unknown> }
/** Checks a search, with the form's values as text, and turns it into what the module gets. Undefined when the setting has no such search. */
export function settingSearch(setting: FieldRules, asked: { query?: string; form?: string; field?: string; fields?: Record<string, string> }, today?: string) {
  const form = asked.form ?? null, field = asked.field ?? null, query = asked.query ?? ''
  const fields = settingForm(setting, form)
  if (!fields) return undefined
  if (field !== null) return fields.some(({ key, search }) => key === field && search) ? { request: { query, form, field, fields: {} } satisfies V1SettingSearch, issues: [] } : undefined
  if (connectionSettingType(setting) !== 'choices' && !setting.search) return undefined
  const values = asked.fields ?? {}
  const issues = settingFieldIssues(fields, values, { today })
  return { request: { query, form, field, fields: issues.length ? {} : parseSettingFields(fields, values) } satisfies V1SettingSearch, issues }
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
  if (setting.default === undefined) return setting.slider && typeof setting.min === 'number' ? String(setting.min) : ''
  if (Array.isArray(setting.default)) return JSON.stringify(setting.default)
  return typeof setting.default === 'object' ? `${setting.default.start}/${setting.default.end}` : String(setting.default)
}
/**
 * Checks one non-empty value against its setting's type. Returns why it's wrong, or undefined. Values travel as
 * text: a number as decimal digits, a duration as minutes, a toggle as `true` or `false`, a date as `2027-02-12`, a time
 * as `07:30`, a range as `start/end`, a colour as `#0e9f6e`, and anything that holds several things as JSON.
 */
export function connectionSettingValueIssue(setting: SettingRules, value: string, { today, stored }: CheckContext = {}): string | undefined {
  const type = connectionSettingType(setting)
  const longest = type === 'choices' || type === 'list' || type === 'addresses' || setting.multiple || setting.search ? choicesValueBytes : type === 'location' ? 128 : setting.maxLength ?? 256
  if (value.length > longest || (value.includes('\n') && !setting.multiline) || !v1ExtensionConnectionSettingValueSchema.safeParse(value).success) {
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
    case 'list': {
      const items = readListItems(value)
      if (!items) return `${setting.label} is a list of items.`
      if (items.length > (setting.maxItems ?? choicesMaxItems)) return `${setting.label} has at most ${setting.maxItems ?? choicesMaxItems} items.`
      const before = new Map((readListItems(stored ?? '[]') ?? []).map(item => [item.id, item.fields]))
      for (const item of items) {
        const [found] = settingFieldIssues(setting.fields ?? [], item.fields, { today, stored: before.get(item.id) })
        if (found) return found.message
      }
      return undefined
    }
    case 'date':
      if (!isCivilDate(value)) return `${setting.label} is a date, such as 2027-02-12.`
      return today && value !== stored ? dateIssue(setting, value, value, today) : undefined
    case 'dateRange': {
      const range = readSettingRange(type, value)
      if (!range) return `${setting.label} is a first and a last day, such as 2027-02-12/2027-02-21.`
      return today && value !== stored ? dateIssue(setting, range.start, range.end, today) : undefined
    }
    case 'time': return isTime(value) ? undefined : `${setting.label} is a time, such as 07:30.`
    case 'timeRange': return readSettingRange(type, value) ? undefined : `${setting.label} is two different times, such as 22:00/07:00.`
    case 'duration': return /^\d{1,7}$/.test(value) ? numberIssue(setting, Number(value), ' minutes') : `${setting.label} is a number of minutes.`
    case 'color': return /^#[0-9a-f]{6}$/.test(value) ? undefined : `${setting.label} is a colour, such as #0e9f6e.`
    case 'choice':
      if (setting.search) return readFound(value) ? undefined : `Choose ${setting.label} from the search.`
      if (setting.multiple) return readPicked(value)?.every(picked => setting.options?.some(option => option.value === picked)) ? undefined : `Choose from the options for ${setting.label}.`
      return setting.options?.some(option => option.value === value) ? undefined : `Choose one of the options for ${setting.label}.`
    case 'number': return /^-?\d+(\.\d+)?$/.test(value) ? numberIssue(setting, Number(value)) : `${setting.label} is a number.`
    case 'toggle': return value === 'true' || value === 'false' ? undefined : `${setting.label} is on or off.`
    case 'address': return readSettingAddress(value) ? undefined : `Enter ${setting.label} as an address, such as <device-ip>:8080 or https://nas.local.`
    default: return undefined
  }
}
/**
 * A checked value as a runtime module sees it: a number for `number`, a boolean for `toggle`, a list of items for
 * `choices`, a list without the links for `addresses`, minutes for `duration`, `{ start, end }` for a range, an item's
 * fields beside its id for `list`, and text otherwise. A `location` is read with `readLocation`, because the host applies the location grant.
 */
export function parseConnectionSettingValue(setting: Pick<SettingRules, 'type' | 'multiple' | 'search' | 'fields'>, value: string): unknown {
  const type = connectionSettingType(setting)
  switch (type) {
    case 'number': case 'duration': return Number(value)
    case 'toggle': return value === 'true'
    case 'choices': return readChoices(value) ?? []
    case 'addresses': return shownAddresses(value)
    case 'list': return (readListItems(value) ?? []).map(({ id, fields }) => ({ id, ...parseSettingFields(setting.fields ?? [], fields) }))
    case 'dateRange': case 'timeRange': return readSettingRange(type, value) ?? null
    case 'choice': return setting.multiple ? readPicked(value) ?? [] : setting.search ? readFound(value) ?? null : value
    default: return value
  }
}
/** A value in the shape the module gets, as the text that travels: for `haku dev` and the testing kit. An item without an id gets one by its place. */
export function settingValueText(setting: Pick<SettingRules, 'type' | 'fields'>, value: unknown): string {
  const type = connectionSettingType(setting)
  if ((type === 'dateRange' || type === 'timeRange') && value && typeof value === 'object') {
    const { start, end } = value as { start?: unknown; end?: unknown }
    return `${start}/${end}`
  }
  if (type === 'list' && Array.isArray(value)) return JSON.stringify(value.map(({ id, ...fields }: Record<string, unknown>, index) => ({ id: id ?? `item${index + 1}`, fields: settingFieldsText(setting.fields ?? [], fields) })))
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)
}
/** A form's values in the shape the module gets, as text. */
export const settingFieldsText = (fields: readonly FieldRules[], values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null && value !== undefined).map(([key, value]) => [key, settingValueText(fields.find(field => field.key === key) ?? {}, value)]))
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
/** One value an Owner enters for an extension, as the manifest's `connection.settings` declares it. Only a multiline text may hold line breaks. */
export const v1ExtensionConnectionSettingValueSchema = z.string().max(choicesValueBytes).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value.replaceAll('\n', '')))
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
  conditionIssues(declaredSettings, (index, message) => context.addIssue({ code: 'custom', path: ['connection', 'settings', index, 'visibleWhen'], message }))
  declaredSettings.forEach((setting, index) => {
    const path = ['connection', 'settings', index]
    // A list from search and a location need extension code: the module answers searches and reads the location.
    if ((setting.type === 'choices' || setting.type === 'list' || setting.type === 'location' || setting.type === 'addresses' || setting.search) && !runtime) {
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
