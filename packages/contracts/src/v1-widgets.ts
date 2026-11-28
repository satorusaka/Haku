import { z } from 'zod'
import { adapterV1CapabilitySchema } from './v1-adapter.ts'
import { boundedWidgetTree, footprintSchema } from './widget.ts'

export const v1WidgetPackageMaxBytes = 256 * 1024
const mapKey = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const boundedText = (max: number) => z.string().min(1).max(max).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const scalar = z.union([z.string().max(512).refine(value => !/[\p{Cs}\0]/u.test(value)), z.number(), z.boolean(), z.null()])
const footprint = footprintSchema.extend({ cols: z.int().min(1).max(40), rows: z.int().min(1).max(40) })

export type V1WidgetNode =
  | { type: 'stack'; children: V1WidgetNode[] }
  | { type: 'text'; setting: string; variant?: 'title' | 'body' }
  | { type: 'value'; input: string; field: string }
  | { type: 'powerControl'; input: string; action: 'setPower' }
  // The display's own clock (ADR-023). hourCycle names a setting whose value is 'h23' or 'h12'.
  | { type: 'time'; hourCycle?: string }
  | { type: 'date'; style: 'long' | 'short' }

const node: z.ZodType<V1WidgetNode> = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('stack'), children: z.array(node).min(1).max(32) }),
  z.strictObject({ type: z.literal('text'), setting: mapKey, variant: z.enum(['title', 'body']).optional() }),
  z.strictObject({ type: z.literal('time'), hourCycle: mapKey.optional() }),
  z.strictObject({ type: z.literal('date'), style: z.enum(['long', 'short']) }),
  z.strictObject({ type: z.literal('value'), input: mapKey, field: mapKey }),
  z.strictObject({ type: z.literal('powerControl'), input: mapKey, action: z.literal('setPower') }),
]))

export const v1WidgetPackageSchema = z.strictObject({
  formatVersion: z.literal(1),
  key: z.string().max(128).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/),
  release: boundedText(64),
  title: boundedText(120),
  footprints: z.array(footprint).min(1).max(16),
  inputs: z.record(mapKey, adapterV1CapabilitySchema).refine(inputs => Object.keys(inputs).length <= 32),
  settingDefaults: z.record(mapKey, scalar).refine(settings => Object.keys(settings).length <= 32),
  root: boundedWidgetTree(node, 128),
}).superRefine((manifest, ctx) => {
  function invalid(path: (string | number)[], message: string) {
    ctx.addIssue({ code: 'custom', path, message })
  }
  const sizes = new Set(manifest.footprints.map(size => size.cols + 'x' + size.rows))
  if (sizes.size !== manifest.footprints.length) invalid(['footprints'], 'Widget footprints must be unique.')

  function visit(node: V1WidgetNode, path: (string | number)[]) {
    if (node.type === 'stack') {
      node.children.forEach((child, index) => visit(child, [...path, 'children', index]))
      return
    }
    if (node.type === 'text') {
      if (!Object.hasOwn(manifest.settingDefaults, node.setting)) invalid([...path, 'setting'], 'Declare the text setting in settingDefaults.')
      return
    }
    if (node.type === 'date') return
    if (node.type === 'time') {
      if (node.hourCycle === undefined) return
      const value = manifest.settingDefaults[node.hourCycle]
      if (value !== 'h23' && value !== 'h12') invalid([...path, 'hourCycle'], "Declare the hour-cycle setting in settingDefaults as 'h23' or 'h12'.")
      return
    }
    if (!Object.hasOwn(manifest.inputs, node.input)) {
      invalid([...path, 'input'], 'Declare the resource input in inputs.')
      return
    }
    const capability = manifest.inputs[node.input]
    if (node.type === 'powerControl') {
      if (capability !== 'light.power.v1') invalid([...path, 'input'], 'A power control requires a light.power.v1 input.')
      return
    }
    const fields = capability === 'light.power.v1' ? ['isOn', 'level'] : ['value', 'unit']
    if (!fields.includes(node.field)) invalid([...path, 'field'], 'Choose a field supplied by the input capability.')
  }
  visit(manifest.root, ['root'])
})

export type V1WidgetPackage = z.infer<typeof v1WidgetPackageSchema>
