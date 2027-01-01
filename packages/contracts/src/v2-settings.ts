// Typed setting declarations for a widget package (ADR-035): what an Owner may configure, and the values that fit.
import { z } from 'zod'
import { iconNameSchema, isIconName, type IconName } from './icons.ts'

const label = z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const choiceValue = z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const iconName = iconNameSchema
const inputField = z.strictObject({ input: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/), field: z.string().min(1).max(128) })

export type V2FixedChoice = { value: string; label: string; icon?: IconName }
/** Fixed choices, or the strings a declared input's array-of-strings field reports. */
export type V2Choices = V2FixedChoice[] | { from: { input: string; field: string } }
/** A map from option to Haku icon name is the value of an optionIcons setting (HAK-151). */
export type V2SettingValue = string | number | boolean | null | string[] | Record<string, string>

const fixedChoices = z.array(z.strictObject({ value: choiceValue, label, icon: iconName.optional() })).min(1).max(24)
  .refine(choices => new Set(choices.map(choice => choice.value)).size === choices.length, 'Choice values must be unique.')
const choices: z.ZodType<V2Choices> = z.union([fixedChoices, z.strictObject({ from: inputField })])

const text = z.strictObject({
  kind: z.literal('text'), label, default: z.string().nullable(), nullable: z.boolean().optional(),
  maxLength: z.int().min(1).max(512).optional(), multiline: z.boolean().optional(),
})
const number = z.strictObject({
  kind: z.literal('number'), label, default: z.number().nullable(), nullable: z.boolean().optional(),
  min: z.number().optional(), max: z.number().optional(), step: z.number().positive().optional(),
})
const toggle = z.strictObject({ kind: z.literal('toggle'), label, default: z.boolean() })
const choice = z.strictObject({ kind: z.literal('choice'), label, choices, default: z.string().nullable(), nullable: z.boolean().optional() })
const icon = z.strictObject({ kind: z.literal('icon'), label, default: iconName })
// auto follows the household's Time format (ADR-040).
const hourCycle = z.strictObject({ kind: z.literal('hourCycle'), label, default: z.enum(['auto', 'h23', 'h12']) })
// Whether the tile draws its surface (ADR-032 amendment, bare tiles; ADR-035): declaring it is how a widget lets an Owner
// remove its background. Off leaves the content where it was with no fill, rim, blur or shadow behind it.
const background = z.strictObject({ kind: z.literal('background'), label, default: z.boolean() })
const list = z.strictObject({
  kind: z.literal('list'), label, of: z.strictObject({ choices }), max: z.int().min(1).max(16), min: z.int().min(0).optional(),
  default: z.array(z.string()).nullable(), offeredBy: inputField.optional(),
  /** What Studio calls the two cards (HAK-388), in place of Shown and Hidden. */
  names: z.strictObject({ shown: label, hidden: label }).optional(),
})
// The icon the Owner picks for each option an input reports (HAK-151), read by a segmented control's iconSetting.
const optionIcons = z.strictObject({
  kind: z.literal('optionIcons'), label, of: z.strictObject({ choices: z.strictObject({ from: inputField }) }), default: z.record(z.string(), z.string()),
})

export const v2SettingDeclaration = z.discriminatedUnion('kind', [text, number, toggle, choice, icon, hourCycle, background, list, optionIcons]).superRefine((declaration, ctx) => {
  const invalid = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message })
  if (declaration.kind === 'number' && declaration.min !== undefined && declaration.max !== undefined && declaration.min > declaration.max) invalid(['min'], 'min must not exceed max.')
  if (declaration.kind === 'list') {
    if (declaration.min !== undefined && declaration.min > declaration.max) invalid(['min'], 'min must not exceed max.')
    if (declaration.offeredBy && !Array.isArray(declaration.of.choices)) invalid(['offeredBy'], 'offeredBy is for lists of fixed choices; choices from an input are already live.')
  }
  const issue = v2SettingValueIssue(declaration, declaration.default)
  if (issue) invalid(['default'], issue)
})
export type V2SettingDeclaration = z.infer<typeof v2SettingDeclaration>

export function v2SettingDefaults(settings: Record<string, V2SettingDeclaration>): Record<string, V2SettingValue> {
  return Object.fromEntries(Object.entries(settings).map(([name, declaration]) => [name, declaration.default]))
}

const clean = (value: string) => !/[\p{Cs}\0]/u.test(value)

/** Why a value does not fit a declaration, or null when it does. Choices from an input are checked for shape only. */
export function v2SettingValueIssue(declaration: V2SettingDeclaration, value: unknown): string | null {
  const nullable = 'nullable' in declaration && declaration.nullable === true
  const fixed = 'choices' in declaration && Array.isArray(declaration.choices) ? declaration.choices.map(item => item.value) : undefined
  switch (declaration.kind) {
    case 'text': {
      if (value === null) return nullable ? null : 'Enter some text.'
      if (typeof value !== 'string' || !clean(value)) return 'Enter some text.'
      const max = declaration.maxLength ?? 512
      return value.length > max ? `Use at most ${max} characters.` : null
    }
    case 'number': {
      if (value === null) return nullable ? null : 'Enter a number.'
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Enter a number.'
      if (declaration.min !== undefined && value < declaration.min) return `Use a number of at least ${declaration.min}.`
      if (declaration.max !== undefined && value > declaration.max) return `Use a number of at most ${declaration.max}.`
      return null
    }
    case 'toggle': case 'background': return typeof value === 'boolean' ? null : 'Use on or off.'
    case 'hourCycle': return value === 'auto' || value === 'h23' || value === 'h12' ? null : 'Use auto, h23 or h12.'
    case 'icon': return isIconName(value) ? null : 'Use a Material Symbols Rounded name or an extension icon.'
    case 'choice': {
      if (value === null) return nullable ? null : 'Pick one of the choices.'
      if (typeof value !== 'string') return 'Pick one of the choices.'
      if (fixed ? !fixed.includes(value) : !choiceValue.safeParse(value).success) return 'Pick one of the choices.'
      return null
    }
    case 'list': {
      const fixedList = Array.isArray(declaration.of.choices) ? declaration.of.choices.map(item => item.value) : undefined
      if (value === null) return fixedList ? 'Pick a list of the choices.' : null
      if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) return 'Pick a list of the choices.'
      if (value.some(item => !choiceValue.safeParse(item).success)) return 'List items must be 1 to 64 characters.'
      if (new Set(value).size !== value.length) return 'List items must be distinct.'
      if (value.length > declaration.max) return `Pick at most ${declaration.max}.`
      if (value.length < (declaration.min ?? 0)) return `Pick at least ${declaration.min}.`
      if (fixedList && value.some(item => !fixedList.includes(item))) return 'Pick only from the choices.'
      return null
    }
    case 'optionIcons': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Pick an icon for each option.'
      const entries = Object.entries(value)
      if (entries.length > 16) return 'Pick icons for at most 16 options.'
      if (entries.some(([option]) => !choiceValue.safeParse(option).success)) return 'Options must be 1 to 64 characters.'
      if (entries.some(([, name]) => !isIconName(name))) return 'Use a Material Symbols Rounded name or an extension icon.'
      return null
    }
  }
}
