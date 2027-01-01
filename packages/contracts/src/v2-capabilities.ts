// Capability schemas (ADR-031, HAK-120). A capability declares the report a resource sends and the typed
// actions it accepts, in a bounded subset of JSON Schema. One definition drives three things: the validator
// for reports and action arguments, the typed contract the widget validator checks binds against, and a
// worst-case report used for publish-time size checks.
import { hakuCapabilityDefinitions } from './v2-haku-capabilities.ts'
import { z } from 'zod'

export const v2CapabilityReportMaxBytes = 64 * 1024
export const v2CapabilityLimits = {
  maxDepth: 6,
  maxProperties: 32,
  maxSchemaNodes: 256,
  maxStringLength: 4096,
  maxItems: 400,
  maxKeyLength: 64,
  maxEnumValues: 32,
  maxActions: 16,
  maxArguments: 8,
} as const

export type V2ScalarSchema =
  | { type: 'boolean'; nullable?: boolean }
  | { type: 'number' | 'integer'; minimum?: number; maximum?: number; nullable?: boolean }
  /** `format: 'picture'`: the text names a picture. Displays never see it: Haku fetches it and gives them its own path, or null. */
  | { type: 'string'; maxLength: number; enum?: string[]; format?: 'picture'; nullable?: boolean }
export type V2ObjectSchema = { type: 'object'; properties: Record<string, V2ValueSchema>; required?: string[]; nullable?: boolean }
export type V2ArraySchema = { type: 'array'; items: V2ValueSchema; maxItems: number; nullable?: boolean }
/** Values under text keys, such as an icon per option: keys are 1 to 64 characters without control characters. */
export type V2MapSchema = { type: 'map'; values: V2ValueSchema; maxEntries: number; nullable?: boolean }
export type V2ValueSchema = V2ScalarSchema | V2ObjectSchema | V2ArraySchema | V2MapSchema
export type V2ArgumentsSchema = { type: 'object'; properties: Record<string, V2ScalarSchema>; required?: string[] }

/** What a bound resource reports and which typed actions it accepts. */
export type V2CapabilityContract = { report: V2ObjectSchema; actions: Readonly<Record<string, { args: V2ArgumentsSchema }>> }
export type V2CapabilityRegistry = Readonly<Record<string, V2CapabilityContract>>
/** A capability file: a contract with its name. */
export type V2CapabilityDefinition = V2CapabilityContract & { name: string }

export const v2CapabilityNameSchema = z.string().max(128).regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+\.v[1-9][0-9]*$/,
  'Name a capability like light.power.v1 or github.contributions.v1.')
const propertyName = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/, 'Name a field with letters, digits and underscores, starting with a letter.')
export const v2ActionNameSchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/, 'Name an action in camelCase, such as setPower or refresh.')
const finite = z.number().refine(Number.isFinite)
const enumValue = z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))

const scalarShapes = [
  z.strictObject({ type: z.literal('boolean'), nullable: z.boolean().optional() }),
  z.strictObject({ type: z.enum(['number', 'integer']), minimum: finite.optional(), maximum: finite.optional(), nullable: z.boolean().optional() }),
  z.strictObject({
    type: z.literal('string'), maxLength: z.int().min(1).max(v2CapabilityLimits.maxStringLength),
    enum: z.array(enumValue).min(1).max(v2CapabilityLimits.maxEnumValues).optional(), format: z.literal('picture').optional(), nullable: z.boolean().optional(),
  }),
] as const
const scalarSchema: z.ZodType<V2ScalarSchema> = z.discriminatedUnion('type', [...scalarShapes])
const properties = <T>(value: z.ZodType<T>) => z.record(propertyName, value)
  .refine(entries => Object.keys(entries).length <= v2CapabilityLimits.maxProperties, `An object declares at most ${v2CapabilityLimits.maxProperties} fields.`)
const valueSchema: z.ZodType<V2ValueSchema> = z.lazy(() => z.discriminatedUnion('type', [
  ...scalarShapes,
  z.strictObject({ type: z.literal('object'), properties: properties(valueSchema), required: z.array(propertyName).optional(), nullable: z.boolean().optional() }),
  z.strictObject({ type: z.literal('array'), items: valueSchema, maxItems: z.int().min(1).max(v2CapabilityLimits.maxItems), nullable: z.boolean().optional() }),
  z.strictObject({ type: z.literal('map'), values: valueSchema, maxEntries: z.int().min(1).max(v2CapabilityLimits.maxItems), nullable: z.boolean().optional() }),
]))
const reportSchema = z.strictObject({ type: z.literal('object'), properties: properties(valueSchema), required: z.array(propertyName).optional() })
const argumentsSchema = z.strictObject({
  type: z.literal('object'),
  properties: properties(scalarSchema).refine(entries => Object.keys(entries).length <= v2CapabilityLimits.maxArguments,
    `An action takes at most ${v2CapabilityLimits.maxArguments} arguments.`),
  required: z.array(propertyName).optional(),
})

type Issue = (path: (string | number)[], message: string) => void

function checkSchema(schema: V2ValueSchema, path: (string | number)[], invalid: Issue) {
  let nodes = 0
  function visit(item: V2ValueSchema, at: (string | number)[], depth: number) {
    nodes += 1
    if (item.type === 'number' || item.type === 'integer') {
      if (item.minimum !== undefined && item.maximum !== undefined && item.minimum > item.maximum) invalid([...at, 'minimum'], 'minimum must not exceed maximum.')
      if (item.type === 'integer' && [item.minimum, item.maximum].some(bound => bound !== undefined && !Number.isSafeInteger(bound))) {
        invalid(at, 'Integer bounds must be safe integers.')
      }
    }
    if (item.type === 'string' && item.format && item.enum) invalid([...at, 'format'], 'A picture is any address, so it takes no enum.')
    if (item.type === 'string' && item.enum) {
      if (new Set(item.enum).size !== item.enum.length) invalid([...at, 'enum'], 'List each enum value once.')
      if (item.enum.some(value => value.length > item.maxLength)) invalid([...at, 'enum'], 'Enum values must fit maxLength.')
    }
    if (item.type !== 'object' && item.type !== 'array' && item.type !== 'map') return
    if (depth >= v2CapabilityLimits.maxDepth) {
      invalid(at, `A capability schema nests at most ${v2CapabilityLimits.maxDepth} objects, arrays or maps.`)
      return
    }
    if (item.type === 'array') {
      visit(item.items, [...at, 'items'], depth + 1)
      return
    }
    if (item.type === 'map') {
      visit(item.values, [...at, 'values'], depth + 1)
      return
    }
    for (const [index, name] of (item.required ?? []).entries()) {
      if (!Object.hasOwn(item.properties, name)) invalid([...at, 'required', index], `Required field ${name} is not declared in properties.`)
    }
    if (new Set(item.required ?? []).size !== (item.required ?? []).length) invalid([...at, 'required'], 'List each required field once.')
    for (const [name, child] of Object.entries(item.properties)) visit(child, [...at, 'properties', name], depth + 1)
  }
  visit(schema, path, 0)
  if (nodes > v2CapabilityLimits.maxSchemaNodes) invalid(path, `A capability schema declares at most ${v2CapabilityLimits.maxSchemaNodes} fields in all; this one declares ${nodes}.`)
}

const encoder = new TextEncoder()
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length

export const v2CapabilityDefinitionSchema = z.strictObject({
  name: v2CapabilityNameSchema,
  report: reportSchema,
  actions: z.record(v2ActionNameSchema, z.strictObject({ args: argumentsSchema }))
    .refine(actions => Object.keys(actions).length <= v2CapabilityLimits.maxActions, `A capability declares at most ${v2CapabilityLimits.maxActions} actions.`),
}).superRefine((definition, ctx) => {
  const invalid: Issue = (path, message) => ctx.addIssue({ code: 'custom', path, message })
  checkSchema(definition.report, ['report'], invalid)
  for (const [name, action] of Object.entries(definition.actions)) checkSchema(action.args, ['actions', name, 'args'], invalid)
  const bytes = jsonBytes(v2WorstCaseValue(definition.report))
  if (bytes > v2CapabilityReportMaxBytes) {
    invalid(['report'], `The largest report this schema allows is ${bytes} bytes; the limit is ${v2CapabilityReportMaxBytes}. Lower maxItems or maxLength.`)
  }
})

/** The JSON value the schema allows that serialises to the most bytes. */
export function v2WorstCaseValue(schema: V2ValueSchema): unknown {
  switch (schema.type) {
    case 'boolean': return false
    case 'integer': {
      const bounds = [schema.minimum ?? -Number.MAX_SAFE_INTEGER, schema.maximum ?? Number.MAX_SAFE_INTEGER]
      return bounds.reduce((a, b) => String(b).length > String(a).length ? b : a)
    }
    case 'number': {
      const { minimum: min, maximum: max } = schema
      const candidates = [-2.2250738585072014e-308, 2.2250738585072014e-308, -Number.MAX_VALUE, Number.MAX_VALUE]
      if (min !== undefined) candidates.push(min)
      if (max !== undefined) candidates.push(max)
      if (min !== undefined && max !== undefined) candidates.push(min + (max - min) * 0.1234567891234567)
      const fits = candidates.filter(value => (min === undefined || value >= min) && (max === undefined || value <= max))
      return fits.reduce((a, b) => String(b).length > String(a).length ? b : a)
    }
    case 'string':
      // Three UTF-8 bytes per UTF-16 unit is the most a permitted character costs.
      return schema.enum ? schema.enum.reduce((a, b) => encoder.encode(b).length > encoder.encode(a).length ? b : a) : '€'.repeat(schema.maxLength)
    case 'array': {
      const item = v2WorstCaseValue(schema.items)
      return Array.from({ length: schema.maxItems }, () => item)
    }
    case 'map': {
      // Distinct keys of the longest length, each character three UTF-8 bytes.
      const value = v2WorstCaseValue(schema.values)
      const key = (index: number) => '€'.repeat(v2CapabilityLimits.maxKeyLength - 1) + String.fromCharCode(0x4e00 + index)
      return Object.fromEntries(Array.from({ length: schema.maxEntries }, (_, index) => [key(index), value]))
    }
    case 'object':
      return Object.fromEntries(Object.entries(schema.properties).map(([name, child]) => [name, v2WorstCaseValue(child)]))
  }
}

/** A deterministic number in [0, 1) for a path, so samples vary by field and list position but not between runs. */
function noise(path: string) {
  let hash = 2166136261
  for (let index = 0; index < path.length; index++) hash = Math.imul(hash ^ path.charCodeAt(index), 16777619)
  return (hash >>> 0) / 2 ** 32
}

/**
 * A plausible value the schema allows, for previews and fixtures: every declared field, lists filled to their
 * limit, numbers spread within their bounds and text taken from the field name. The same schema gives the same value.
 */
export function v2SampleValue(schema: V2ValueSchema, path = 'value'): unknown {
  const name = path.split('.').filter(part => !/^\d+$/.test(part)).at(-1) ?? 'value'
  switch (schema.type) {
    case 'boolean': return noise(path) < 0.7
    case 'integer': case 'number': {
      const low = schema.minimum ?? (schema.maximum !== undefined ? Math.min(0, schema.maximum - (schema.type === 'integer' ? 10 : 100)) : 0)
      const high = schema.maximum ?? low + (schema.type === 'integer' ? 10 : 100)
      const value = low + (high - low) * noise(path)
      return schema.type === 'integer' ? Math.min(high, Math.max(low, Math.round(value))) : Math.round(value * 10) / 10
    }
    case 'string': {
      if (schema.format === 'picture') return 'demo.picture.' + (1 + Math.floor(noise(path) * 8))
      if (schema.enum) return schema.enum[Math.floor(noise(path) * schema.enum.length)]
      const text = name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
      return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, schema.maxLength)
    }
    case 'array': return Array.from({ length: schema.maxItems }, (_, index) => v2SampleValue(schema.items, `${path}.${index}`))
    case 'map': return Object.fromEntries(Array.from({ length: Math.min(schema.maxEntries, 3) },
      (_, index) => [`${name.replace(/_/g, ' ')} ${index + 1}`.slice(-v2CapabilityLimits.maxKeyLength), v2SampleValue(schema.values, `${path}.${index}`)]))
    case 'object':
      return Object.fromEntries(Object.entries(schema.properties).map(([field, child]) => [field, v2SampleValue(child, `${path}.${field}`)]))
  }
}

const safeText = (value: string) => !/[\p{Cc}\p{Cs}]/u.test(value.replace(/[\t\n]/g, ''))

/** A Zod validator for values of the schema: reports, or an action's arguments. */
export function v2ValueValidator(schema: V2ValueSchema): z.ZodType<unknown> {
  let base: z.ZodType<unknown>
  switch (schema.type) {
    case 'boolean': base = z.boolean(); break
    case 'number': case 'integer': {
      let number = schema.type === 'integer' ? z.int() : z.number().refine(Number.isFinite)
      if (schema.minimum !== undefined) number = number.refine(value => value >= schema.minimum!, `Use a value of at least ${schema.minimum}.`)
      if (schema.maximum !== undefined) number = number.refine(value => value <= schema.maximum!, `Use a value of at most ${schema.maximum}.`)
      base = number
      break
    }
    case 'string':
      base = schema.enum ? z.enum(schema.enum as [string, ...string[]]) : z.string().max(schema.maxLength).refine(safeText, 'Text may not contain control characters.')
      break
    case 'array': base = z.array(v2ValueValidator(schema.items)).max(schema.maxItems); break
    case 'map': {
      const key = z.string().min(1).max(v2CapabilityLimits.maxKeyLength).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value), 'Keys may not contain control characters.')
      base = z.record(key, v2ValueValidator(schema.values))
        .refine(entries => Object.keys(entries).length <= schema.maxEntries, `Use at most ${schema.maxEntries} entries.`)
      break
    }
    case 'object': {
      const required = new Set(schema.required ?? [])
      base = z.strictObject(Object.fromEntries(Object.entries(schema.properties).map(([name, child]) => {
        const field = v2ValueValidator(child)
        return [name, required.has(name) ? field : field.optional()]
      })))
      break
    }
  }
  return schema.nullable ? base.nullable() : base
}

/** Validates a report against its capability, including the size limit. */
export function v2ReportValidator(contract: V2CapabilityContract) {
  return v2ValueValidator(contract.report).refine(value => jsonBytes(value) <= v2CapabilityReportMaxBytes,
    `A report is at most ${v2CapabilityReportMaxBytes} bytes.`)
}

/** Builds a registry from capability definitions; a name may appear once. */
export function v2CapabilityRegistry(definitions: readonly V2CapabilityDefinition[]): V2CapabilityRegistry {
  const registry: Record<string, V2CapabilityContract> = {}
  for (const { name, report, actions } of definitions) {
    if (Object.hasOwn(registry, name)) throw new Error(`Capability ${name} is defined twice.`)
    registry[name] = { report, actions }
  }
  return registry
}

/**
 * The argument a toggle, slider or stepper sends its value in: the action's one required argument, or its only
 * argument. Undefined when the action has no such single argument; the widget validator rejects those controls.
 */
export function v2ControlArgument(contract: V2CapabilityContract | undefined, action: string) {
  const declared = contract && Object.hasOwn(contract.actions, action) ? contract.actions[action] : undefined
  if (!declared) return undefined
  const names = Object.keys(declared.args.properties)
  const required = names.filter(name => declared.args.required?.includes(name))
  const sent = required.length ? required : names
  return sent.length === 1 ? sent[0] : undefined
}

/** The schema reached by following a bind path's fields from a value schema, or undefined if no such field. */
export function v2ResolveField(schema: V2ValueSchema, fields: readonly string[]): V2ValueSchema | undefined {
  let current: V2ValueSchema | undefined = schema
  for (const field of fields) {
    if (!current) return undefined
    if (current.type === 'object') current = Object.hasOwn(current.properties, field) ? current.properties[field] : undefined
    else if (current.type === 'array') current = /^(?:0|[1-9][0-9]{0,2})$/.test(field) && Number(field) < current.maxItems ? current.items : undefined
    else return undefined
  }
  return current
}

/** weather.forecast.v1 conditions (Home Assistant's, partlycloudy written partly-cloudy). */
export const v2WeatherConditions = [
  'sunny', 'clear-night', 'partly-cloudy', 'cloudy', 'fog', 'rainy', 'pouring', 'lightning', 'lightning-rainy',
  'snowy', 'snowy-rainy', 'hail', 'windy', 'exceptional',
] as const
const weatherConditions = v2WeatherConditions

/**
 * A group's members (ADR-033 amendment, groups): how many there are, how many are on, and up to 32 of them by their Haku
 * resource key, name and power. Members Haku doesn't map count in the total but aren't listed. Present only on a group.
 */
export const v2GroupMembersSchema = {
  type: 'object', nullable: true,
  properties: {
    total: { type: 'integer', minimum: 0, maximum: 10000 },
    on: { type: 'integer', minimum: 0, maximum: 10000 },
    items: {
      type: 'array', maxItems: 32,
      items: {
        type: 'object',
        properties: { key: { type: 'string', maxLength: 128 }, label: { type: 'string', maxLength: 120 }, isOn: { type: 'boolean' } },
        required: ['key', 'label', 'isOn'],
      },
    },
  },
  required: ['total', 'on', 'items'],
} as const satisfies V2ObjectSchema
/** Switches one member of a group, by its key in `members.items`. */
const setMemberPower = {
  args: { type: 'object', properties: { member: { type: 'string', maxLength: 128 }, isOn: { type: 'boolean' } }, required: ['member', 'isOn'] },
} as const satisfies { args: V2ArgumentsSchema }

export const v2StandardCapabilityDefinitions: readonly V2CapabilityDefinition[] = [
  {
    name: 'light.power.v1',
    // A light reports its power and, when the provider knows it, its brightness as a 0-100 level (ADR-024).
    report: { type: 'object', properties: { isOn: { type: 'boolean' }, level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['isOn'] },
    // setLevel sets the brightness; level 0 turns the light off (HAK-99, ADR-032).
    actions: {
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      setLevel: { args: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['level'] } },
    },
  },
  {
    // A light with everything it offers (ADR-033 amendment, lights): power, brightness, warmth (colour temperature) and
    // effects. level is 0-100 (0 while off; a light that doesn't dim reads 100 while on). warmth is null when the light
    // has no colour temperature; its kelvin is null while the light shows a colour, so a tile says "Colour" instead of a
    // stale number. effects lists the light's effects, and supports says which of level, warmth and effect it takes.
    name: 'light.control.v1',
    report: {
      type: 'object',
      properties: {
        isOn: { type: 'boolean' },
        level: { type: 'integer', minimum: 0, maximum: 100 },
        warmth: {
          type: 'object', nullable: true,
          properties: {
            kelvin: { type: 'integer', minimum: 1000, maximum: 12000, nullable: true },
            min: { type: 'integer', minimum: 1000, maximum: 12000 },
            max: { type: 'integer', minimum: 1000, maximum: 12000 },
          },
          required: ['kelvin', 'min', 'max'],
        },
        effect: { type: 'string', maxLength: 64, nullable: true },
        effects: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 16 },
        members: v2GroupMembersSchema,
        supports: {
          type: 'object',
          properties: { level: { type: 'boolean' }, warmth: { type: 'boolean' }, effect: { type: 'boolean' } },
          required: ['level', 'warmth', 'effect'],
        },
      },
      required: ['isOn', 'level', 'warmth', 'effect', 'effects', 'supports'],
    },
    actions: {
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      // Level 0 turns the light off, as on light.power.v1 (HAK-99).
      setLevel: { args: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['level'] } },
      // Kelvin, clamped to the light's own range by the integration.
      setWarmth: { args: { type: 'object', properties: { kelvin: { type: 'integer', minimum: 1000, maximum: 12000 } }, required: ['kelvin'] } },
      // One of the effects the light lists.
      setEffect: { args: { type: 'object', properties: { effect: { type: 'string', maxLength: 64 } }, required: ['effect'] } },
      setMemberPower,
    },
  },
  {
    // A light's warmth alone (ADR-033 amendment, lights): only lights with a colour temperature list it, so the Warmth
    // widget binds only to those. kelvin is null while the light is off or shows a colour; min and max are its range.
    name: 'light.warmth.v1',
    report: {
      type: 'object',
      properties: {
        isOn: { type: 'boolean' },
        kelvin: { type: 'integer', minimum: 1000, maximum: 12000, nullable: true },
        min: { type: 'integer', minimum: 1000, maximum: 12000 },
        max: { type: 'integer', minimum: 1000, maximum: 12000 },
      },
      required: ['isOn', 'kelvin', 'min', 'max'],
    },
    actions: {
      setWarmth: { args: { type: 'object', properties: { kelvin: { type: 'integer', minimum: 1000, maximum: 12000 } }, required: ['kelvin'] } },
    },
  },
  {
    // A fan (ADR-033 amendment, fans): power, speed (0-100; 0 while off, 100 while on for a fan without speeds, null when
    // the fan doesn't say), the size of one speed, a preset from its
    // list, oscillation and direction (null when the fan doesn't do them), and which of these it supports. A fan group
    // also reports its members.
    name: 'fan.control.v1',
    report: {
      type: 'object',
      properties: {
        isOn: { type: 'boolean' },
        speed: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
        // The size of one of the fan's speeds, in percent (33.33 for a three-speed fan); 1 when it is stepless.
        speedStep: { type: 'number', minimum: 1, maximum: 100 },
        preset: { type: 'string', maxLength: 64, nullable: true },
        presets: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 16 },
        oscillating: { type: 'boolean', nullable: true },
        direction: { type: 'string', maxLength: 8, enum: ['forward', 'reverse'], nullable: true },
        // The directions it turns: both, or none when it has no direction.
        directions: { type: 'array', items: { type: 'string', maxLength: 8, enum: ['forward', 'reverse'] }, maxItems: 2 },
        supports: {
          type: 'object',
          properties: { speed: { type: 'boolean' }, preset: { type: 'boolean' }, oscillate: { type: 'boolean' }, direction: { type: 'boolean' } },
          required: ['speed', 'preset', 'oscillate', 'direction'],
        },
        members: v2GroupMembersSchema,
      },
      required: ['isOn', 'speed', 'supports'],
    },
    actions: {
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      // Speed 0 turns the fan off.
      setSpeed: { args: { type: 'object', properties: { speed: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['speed'] } },
      // A preset must be one in presets.
      setPreset: { args: { type: 'object', properties: { preset: { type: 'string', maxLength: 64 } }, required: ['preset'] } },
      setOscillating: { args: { type: 'object', properties: { oscillating: { type: 'boolean' } }, required: ['oscillating'] } },
      setDirection: { args: { type: 'object', properties: { direction: { type: 'string', maxLength: 8, enum: ['forward', 'reverse'] } }, required: ['direction'] } },
      setMemberPower,
    },
  },
  // Generic controls (ADR-033): any integration maps what it can switch, dim, set, press or choose to these, and the
  // basic widgets (Switch, Icon switch, Slider, Stepper, Button, Mode) bind to them.
  {
    name: 'control.power.v1',
    // Something that switches on and off: a light, a plug, a fan, a cover (open is on). A group also reports its members.
    report: { type: 'object', properties: { isOn: { type: 'boolean' }, members: v2GroupMembersSchema }, required: ['isOn'] },
    actions: { setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } }, setMemberPower },
  },
  {
    name: 'control.level.v1',
    // A 0-100 level: a dimmable light's brightness, a fan's speed, a cover's position. isOn is reported when the device
    // also switches; level 0 then means off.
    report: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 }, isOn: { type: 'boolean' }, members: v2GroupMembersSchema }, required: ['level'] },
    actions: {
      setLevel: { args: { type: 'object', properties: { level: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['level'] } },
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      setMemberPower,
    },
  },
  {
    name: 'control.number.v1',
    // A settable number with its range and step: a target humidity, a timer, an input_number.
    report: {
      type: 'object',
      properties: {
        value: { type: 'number' }, min: { type: 'number' }, max: { type: 'number' },
        step: { type: 'number', minimum: 0.001 }, unit: { type: 'string', maxLength: 32, nullable: true },
      },
      required: ['value', 'min', 'max', 'step'],
    },
    actions: { setValue: { args: { type: 'object', properties: { value: { type: 'number' } }, required: ['value'] } } },
  },
  {
    name: 'control.press.v1',
    // Something to press or run: a button, a scene, a script. It reports nothing beyond being reachable.
    report: { type: 'object', properties: {}, required: [] },
    actions: { press: { args: { type: 'object', properties: {}, required: [] } } },
  },
  {
    name: 'control.mode.v1',
    // One option from a list: a select, an input_select, a fan preset. icons and labels, when sent, give the icon (a Haku
    // icon name) and name the integration suggests for an option, keyed by the option; options it has nothing for are left out (ADR-036).
    report: {
      type: 'object',
      properties: {
        mode: { type: 'string', maxLength: 64, nullable: true },
        modes: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 16 },
        icons: { type: 'map', values: { type: 'string', maxLength: 64 }, maxEntries: 16 },
        labels: { type: 'map', values: { type: 'string', maxLength: 64 }, maxEntries: 16 },
      },
      required: ['mode', 'modes'],
    },
    actions: { setMode: { args: { type: 'object', properties: { mode: { type: 'string', maxLength: 64 } }, required: ['mode'] } } },
  },
  {
    // A blind, shade, curtain, garage door or gate (ADR-033 amendment, covers). state is where it is or which way it is
    // moving, position how far open it is (0-100, null when the cover doesn't report one), since when the state last
    // changed (for "Open · 12 min"), deviceClass what kind of cover it is, and supports which actions it accepts. A
    // cover that stopped part way reports open.
    name: 'cover.position.v1',
    report: {
      type: 'object',
      properties: {
        state: { type: 'string', maxLength: 8, enum: ['open', 'closed', 'opening', 'closing'] },
        position: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
        since: { type: 'string', maxLength: 40, nullable: true },
        deviceClass: { type: 'string', maxLength: 32, nullable: true },
        supports: {
          type: 'object',
          properties: { open: { type: 'boolean' }, close: { type: 'boolean' }, stop: { type: 'boolean' }, position: { type: 'boolean' } },
          required: ['open', 'close', 'stop', 'position'],
        },
      },
      required: ['state', 'position', 'supports'],
    },
    actions: {
      open: { args: { type: 'object', properties: {} } },
      close: { args: { type: 'object', properties: {} } },
      stop: { args: { type: 'object', properties: {} } },
      setPosition: { args: { type: 'object', properties: { position: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['position'] } },
    },
  },
  {
    name: 'sensor.number.v1',
    report: {
      type: 'object',
      properties: {
        value: { type: 'number' }, unit: { type: 'string', maxLength: 32 },
        digits: { type: 'integer', minimum: 0, maximum: 6 }, deviceClass: { type: 'string', maxLength: 32 },
      },
      required: ['value'],
    },
    actions: {},
  },
  {
    name: 'sensor.state.v1',
    report: {
      type: 'object',
      properties: {
        state: { type: 'string', maxLength: 255 }, label: { type: 'string', maxLength: 64 },
        active: { type: 'boolean', nullable: true }, deviceClass: { type: 'string', maxLength: 32 },
      },
      required: ['state', 'label', 'active'],
    },
    actions: {},
  },
  {
    // A media player (HAK-130). position is in seconds as measured at positionAt, so a display counts forward while
    // playing instead of the provider reporting every second. artwork is the provider's reference to the cover art;
    // displays load it only through the server. supports lists the actions this player accepts.
    name: 'media.playback.v1',
    report: {
      type: 'object',
      properties: {
        state: { type: 'string', maxLength: 16, enum: ['playing', 'paused', 'idle'] },
        // Whether the player is on; a player that is off is idle. Missing when the provider doesn't say.
        isOn: { type: 'boolean' },
        title: { type: 'string', maxLength: 256, nullable: true },
        artist: { type: 'string', maxLength: 256, nullable: true },
        album: { type: 'string', maxLength: 256, nullable: true },
        // The player's input: an HDMI port on a TV, Line-in or TV on a speaker, the Connect device on Spotify. sources lists
        // the inputs it can switch to (up to 16), for setSource. app is the app playing, which can't be picked.
        source: { type: 'string', maxLength: 120, nullable: true },
        sources: { type: 'array', maxItems: 16, items: { type: 'string', maxLength: 120 } },
        app: { type: 'string', maxLength: 120, nullable: true },
        // Shuffle and repeat, when the player reports them. repeatModes lists the repeat modes it cycles through.
        shuffle: { type: 'boolean', nullable: true },
        repeat: { type: 'string', maxLength: 8, enum: ['off', 'all', 'one'], nullable: true },
        repeatModes: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 8, enum: ['off', 'all', 'one'] } },
        artwork: { type: 'string', maxLength: 1024, format: 'picture', nullable: true },
        duration: { type: 'number', minimum: 0, maximum: 604800, nullable: true },
        position: { type: 'number', minimum: 0, maximum: 604800, nullable: true },
        positionAt: { type: 'string', maxLength: 40, nullable: true },
        volume: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
        supports: {
          type: 'object',
          properties: {
            play: { type: 'boolean' }, pause: { type: 'boolean' }, next: { type: 'boolean' },
            previous: { type: 'boolean' }, setVolume: { type: 'boolean' }, setPower: { type: 'boolean' },
            // The player can jump to a position (HAK-161). Optional, so reports from before seek stay valid.
            seek: { type: 'boolean' },
            // Shuffle, repeat and switching the input. Optional, so earlier reports stay valid.
            shuffle: { type: 'boolean' }, repeat: { type: 'boolean' }, source: { type: 'boolean' },
          },
          required: ['play', 'pause', 'next', 'previous', 'setVolume'],
        },
      },
      required: ['state', 'supports'],
    },
    actions: {
      play: { args: { type: 'object', properties: {} } },
      pause: { args: { type: 'object', properties: {} } },
      next: { args: { type: 'object', properties: {} } },
      previous: { args: { type: 'object', properties: {} } },
      setVolume: { args: { type: 'object', properties: { volume: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['volume'] } },
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      // Jumps to a position in the current item, in seconds (HAK-161).
      seek: { args: { type: 'object', properties: { position: { type: 'number', minimum: 0, maximum: 604800 } }, required: ['position'] } },
      setShuffle: { args: { type: 'object', properties: { shuffle: { type: 'boolean' } }, required: ['shuffle'] } },
      setRepeat: { args: { type: 'object', properties: { repeat: { type: 'string', maxLength: 8, enum: ['off', 'all', 'one'] } }, required: ['repeat'] } },
      // Switches to one of the inputs in sources.
      setSource: { args: { type: 'object', properties: { source: { type: 'string', maxLength: 120 } }, required: ['source'] } },
    },
  },
  {
    // A thermostat or air conditioner (HAK-144, ADR-032). mode is the HVAC mode the unit is set to and action what it is
    // doing now, so "Cool" can be "idle" at the target. Temperatures are in unit; min, max and step bound the target.
    // The mode, fan and swing lists say what this unit offers; an empty list hides that control.
    name: 'climate.control.v1',
    report: {
      type: 'object',
      properties: {
        isOn: { type: 'boolean' },
        mode: { type: 'string', maxLength: 16, enum: ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'], nullable: true },
        modes: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 16, enum: ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'] } },
        action: { type: 'string', maxLength: 16, enum: ['off', 'heating', 'cooling', 'drying', 'idle', 'fan', 'preheating', 'defrosting'], nullable: true },
        current: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        target: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        unit: { type: 'string', maxLength: 8 },
        min: { type: 'number', minimum: -100, maximum: 200 },
        max: { type: 'number', minimum: -100, maximum: 200 },
        step: { type: 'number', minimum: 0.01, maximum: 10 },
        fanMode: { type: 'string', maxLength: 32, nullable: true },
        fanModes: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 32 } },
        swing: { type: 'string', maxLength: 32, nullable: true },
        swingModes: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 32 } },
        swingHorizontal: { type: 'string', maxLength: 32, nullable: true },
        swingHorizontalModes: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 32 } },
      },
      required: ['isOn', 'unit', 'min', 'max', 'step'],
    },
    actions: {
      setPower: { args: { type: 'object', properties: { isOn: { type: 'boolean' } }, required: ['isOn'] } },
      setTarget: { args: { type: 'object', properties: { target: { type: 'number', minimum: -100, maximum: 200 } }, required: ['target'] } },
      setMode: { args: { type: 'object', properties: { mode: { type: 'string', maxLength: 16, enum: ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'] } }, required: ['mode'] } },
      setFanMode: { args: { type: 'object', properties: { fanMode: { type: 'string', maxLength: 32 } }, required: ['fanMode'] } },
      setSwing: { args: { type: 'object', properties: { swing: { type: 'string', maxLength: 32 } }, required: ['swing'] } },
      setSwingHorizontal: { args: { type: 'object', properties: { swingHorizontal: { type: 'string', maxLength: 32 } }, required: ['swingHorizontal'] } },
    },
  },
  {
    // A calendar's upcoming events (HAK-130): at most 40 in the next 7 days, earliest first. start and end are ISO
    // 8601 times with an offset; an all-day event starts and ends at midnight in the household's time zone. When a widget
    // combines several calendars (a multi-resource input), each event's calendarIndex is its calendar's place in the
    // widget's list (for a stable colour), and calendars lists the calendars' names in that order.
    name: 'calendar.events.v1',
    report: {
      type: 'object',
      properties: {
        events: {
          type: 'array', maxItems: 40,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', maxLength: 200 },
              start: { type: 'string', maxLength: 40 },
              end: { type: 'string', maxLength: 40 },
              allDay: { type: 'boolean' },
              calendar: { type: 'string', maxLength: 120, nullable: true },
              calendarIndex: { type: 'integer', minimum: 0, maximum: 7 },
            },
            required: ['title', 'start', 'end', 'allDay'],
          },
        },
        calendars: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 120 } },
      },
      required: ['events'],
    },
    actions: {},
  },
  {
    // Weather where the household is: the condition and temperature now, today's high and low, and up to 12 hours ahead.
    // Temperatures are in unit. Conditions follow Home Assistant's, with partlycloudy written partly-cloudy and
    // windy-variant folded into windy. hourly times are ISO 8601 with an offset, earliest first. rainAt is the first hour
    // ahead when rain is likely (a wet condition or a 50% chance), null when it is raining now or none is forecast.
    // location names the place the forecast is for, when the provider knows it. daily (optional) is today and up to 9 days
    // after, earliest first: each time falls within its day (midday where the forecast is), with its high, low and
    // chance of rain. today (optional) is every hour of today where the forecast is, from midnight to the midnight that
    // ends it, so the passed hours stay: leave it out when the service only looks ahead. timeZone is the forecast's IANA time zone when it isn't the household's: widgets then show its times
    // and days as clocks there do. credit names the service the forecast must be credited to, for providers whose licence asks for it.
    name: 'weather.forecast.v1',
    report: {
      type: 'object',
      properties: {
        location: { type: 'string', maxLength: 80, nullable: true },
        timeZone: { type: 'string', maxLength: 64, nullable: true },
        credit: { type: 'string', maxLength: 24, nullable: true },
        condition: { type: 'string', maxLength: 24, enum: [...weatherConditions], nullable: true },
        temperature: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        unit: { type: 'string', maxLength: 4, enum: ['°C', '°F'] },
        high: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        low: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        humidity: { type: 'number', minimum: 0, maximum: 100, nullable: true },
        // HAK-457: what the temperature feels like (in unit), wind now and the UV index.
        feelsLike: { type: 'number', minimum: -100, maximum: 200, nullable: true },
        windSpeed: { type: 'number', minimum: 0, maximum: 500, nullable: true },
        windUnit: { type: 'string', maxLength: 8, enum: ['km/h', 'm/s', 'mph', 'kn'], nullable: true },
        windBearing: { type: 'number', minimum: 0, maximum: 360, nullable: true },
        windDirection: { type: 'string', maxLength: 2, enum: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], nullable: true },
        uvIndex: { type: 'number', minimum: 0, maximum: 30, nullable: true },
        rainAt: { type: 'string', maxLength: 40, nullable: true },
        hourly: {
          type: 'array', maxItems: 12,
          items: {
            type: 'object',
            properties: {
              time: { type: 'string', maxLength: 40 },
              condition: { type: 'string', maxLength: 24, enum: [...weatherConditions], nullable: true },
              temperature: { type: 'number', minimum: -100, maximum: 200, nullable: true },
              precipitation: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
            },
            required: ['time'],
          },
        },
        // 24 hours and the closing midnight; one more on the day clocks go back.
        today: {
          type: 'array', maxItems: 26,
          items: {
            type: 'object',
            properties: {
              time: { type: 'string', maxLength: 40 },
              condition: { type: 'string', maxLength: 24, enum: [...weatherConditions], nullable: true },
              temperature: { type: 'number', minimum: -100, maximum: 200, nullable: true },
              precipitation: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
            },
            required: ['time'],
          },
        },
        daily: {
          type: 'array', maxItems: 10,
          items: {
            type: 'object',
            properties: {
              time: { type: 'string', maxLength: 40 },
              condition: { type: 'string', maxLength: 24, enum: [...weatherConditions], nullable: true },
              high: { type: 'number', minimum: -100, maximum: 200, nullable: true },
              low: { type: 'number', minimum: -100, maximum: 200, nullable: true },
              precipitation: { type: 'integer', minimum: 0, maximum: 100, nullable: true },
            },
            required: ['time'],
          },
        },
      },
      required: ['unit', 'hourly'],
    },
    actions: {},
  },
  {
    // The tasks of one to-do list, in the list's own order (HAK-736). due is a date, or an ISO 8601 time with the offset
    // where the household is, so dates and times sort together; timed says which. Finished tasks may be left out: doneAt says
    // when one was finished, where the service keeps it. open counts every unfinished task, also those that didn't fit.
    // setDone carries the state the display wants, so a second tap undoes the first.
    name: 'tasks.list.v1',
    report: {
      type: 'object',
      properties: {
        items: {
          type: 'array', maxItems: 80,
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', maxLength: 48 },
              title: { type: 'string', maxLength: 120 },
              done: { type: 'boolean' },
              due: { type: 'string', maxLength: 32, nullable: true },
              timed: { type: 'boolean' },
              doneAt: { type: 'string', maxLength: 32, nullable: true },
            },
            required: ['id', 'title', 'done'],
          },
        },
        open: { type: 'integer', minimum: 0, maximum: 10_000 },
      },
      required: ['items', 'open'],
    },
    actions: {
      setDone: { args: { type: 'object', properties: { item: { type: 'string', maxLength: 48 }, done: { type: 'boolean' } }, required: ['item', 'done'] } },
    },
  },
  ...hakuCapabilityDefinitions,
]

export const v2StandardCapabilities: V2CapabilityRegistry = v2CapabilityRegistry(v2StandardCapabilityDefinitions)

/**
 * Capabilities whose reports the server can merge, so a widget input may take several resources of them
 * (`multiple: { mode: 'combine' }`). calendar.events.v1: events not yet over from every calendar, earliest first, at most
 * 40, each tagged with its calendar's name and place in the list (apps/server runtime/combine.ts).
 */
export const v2CombinableCapabilities: ReadonlySet<string> = new Set(['calendar.events.v1'])
