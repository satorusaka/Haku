// Widget package format version 2 (ADR-031). A package is data: one layout per footprint,
// built from Haku primitives and styled through the system's roles, palette and transitions.
import { z } from 'zod'
import { v2IconNames, type V2IconName } from './v2-icons.ts'

export const v2WidgetPackageMaxBytes = 256 * 1024

// Provisional render budgets (HAK-106 measures the final numbers on the reference kiosk).
export const v2WidgetBudgets = {
  maxDepth: 12,
  minNodesPerLayout: 32,
  nodesPerCell: 16,
  maxNodesPerLayout: 256,
  maxRepeatItems: 400,
  maxRenderedNodesPerLayout: 1600,
  maxExpressionOperations: 32,
  maxIcons: 64,
  maxIconBytes: 8 * 1024,
} as const

export function v2NodeBudget(footprint: V2Footprint) {
  if (footprint === 'full') return v2WidgetBudgets.maxNodesPerLayout
  const { cols, rows } = parseFootprint(footprint)
  return Math.min(v2WidgetBudgets.maxNodesPerLayout, Math.max(v2WidgetBudgets.minNodesPerLayout, v2WidgetBudgets.nodesPerCell * cols * rows))
}

// Capabilities: what a bound resource reports (fields) and which actions it accepts.
export type V2CapabilityContract = { fields: readonly string[]; actions: readonly string[] }
export type V2CapabilityRegistry = Readonly<Record<string, V2CapabilityContract>>

export const v2StandardCapabilities: V2CapabilityRegistry = {
  'light.power.v1': { fields: ['isOn', 'level'], actions: ['setPower'] },
  'sensor.number.v1': { fields: ['value', 'unit'], actions: [] },
}

// Display reference surfaces (Solid chassis) used for palette contrast checks.
const referenceSurface = { light: '#f4f4f2', dark: '#1a1b1e' } as const

const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)
const boundedText = (max: number) => z.string().min(1).max(max).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const scalar = z.union([z.string().max(512).refine(value => !/[\p{Cs}\0]/u.test(value)), z.number(), z.boolean(), z.null()])
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a six-digit hex colour such as #3a7bd5.')
const capabilityName = z.string().max(128).regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+\.v[1-9][0-9]*$/,
  'Name a capability like light.power.v1 or github.contributions.v1.')

const footprintKey = z.string().regex(/^(?:[1-9]|[1-3][0-9]|40)x(?:[1-9]|[1-3][0-9]|40)$|^full$/, "Use a footprint such as '2x2', or 'full'.")
export type V2Footprint = string
function parseFootprint(footprint: string) {
  const [cols = 0, rows = 0] = footprint.split('x').map(Number)
  return { cols, rows }
}

// Expressions: a fixed, bounded set. No JavaScript.
export type V2Expression =
  | string | number | boolean | null
  | { bind: string }
  | { op: 'compare'; cmp: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte'; args: [V2Expression, V2Expression] }
  | { op: 'and' | 'or'; args: V2Expression[] }
  | { op: 'not'; arg: V2Expression }
  | { op: 'default'; args: [V2Expression, V2Expression] }
  | { op: 'format'; value: V2Expression; style: 'number' | 'percent' | 'date' | 'time' | 'duration' | 'relative'; digits?: number; unit?: string }
  | { op: 'scale'; value: V2Expression; domain: [number, number]; steps: number }
  | { op: 'clamp'; value: V2Expression; min: number; max: number }

const bindPath = z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){0,4}$/)
const expression: z.ZodType<V2Expression> = z.lazy(() => z.union([
  scalar,
  z.strictObject({ bind: bindPath }),
  z.strictObject({ op: z.literal('compare'), cmp: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte']), args: z.tuple([expression, expression]) }),
  z.strictObject({ op: z.enum(['and', 'or']), args: z.array(expression).min(2).max(8) }),
  z.strictObject({ op: z.literal('not'), arg: expression }),
  z.strictObject({ op: z.literal('default'), args: z.tuple([expression, expression]) }),
  z.strictObject({
    op: z.literal('format'), value: expression, style: z.enum(['number', 'percent', 'date', 'time', 'duration', 'relative']),
    digits: z.int().min(0).max(3).optional(), unit: boundedText(16).optional(),
  }),
  z.strictObject({ op: z.literal('scale'), value: expression, domain: z.tuple([z.number(), z.number()]), steps: z.int().min(2).max(9) }),
  z.strictObject({ op: z.literal('clamp'), value: expression, min: z.number(), max: z.number() }),
]))

// Colour: a semantic token, an author palette entry, or a step of a ramp (accent or palette).
const colorToken = z.enum(['primary', 'secondary', 'tertiary', 'accent', 'success', 'warning', 'danger', 'fill', 'fillStrong'])
export type V2Color = z.infer<typeof colorToken> | { palette: string } | { ramp: 'accent' | { palette: string }; step: V2Expression; steps: number }
const color: z.ZodType<V2Color> = z.union([
  colorToken,
  z.strictObject({ palette: key }),
  z.strictObject({ ramp: z.union([z.literal('accent'), z.strictObject({ palette: key })]), step: expression, steps: z.int().min(2).max(9) }),
])

const typeRole = z.enum(['display', 'title', 'body', 'label', 'caption'])
const transition = z.enum(['crossfade', 'blurSwap', 'slide', 'numberRoll'])
const gap = z.int().min(0).max(6)
const items = z.strictObject({ bind: bindPath })
const imageSource = z.union([z.strictObject({ asset: key }), z.strictObject({ bind: bindPath })])

type Common = {
  id?: string
  when?: V2Expression
  accent?: boolean
  priority?: 'required' | 'preferred' | 'optional'
  transition?: z.infer<typeof transition>
}
type Control = { input: string; action: string }
export type V2WidgetNode = Common & (
  | { type: 'stack'; axis?: 'vertical' | 'horizontal'; gap?: number; align?: 'start' | 'center' | 'end' | 'stretch'; justify?: 'start' | 'center' | 'end' | 'between'; children: V2WidgetNode[] }
  | { type: 'grid'; columns: number; gap?: number; children: V2WidgetNode[] }
  | { type: 'overlay'; children: V2WidgetNode[] }
  | { type: 'spacer' }
  | { type: 'text'; text: V2Expression; role: z.infer<typeof typeRole>; weight?: 'regular' | 'medium' | 'bold'; lines?: number; color?: V2Color }
  | { type: 'value'; value: V2Expression; unit?: V2Expression; role?: z.infer<typeof typeRole>; tabular?: boolean; color?: V2Color }
  | { type: 'icon'; icon: { name: V2IconName } | { asset: string }; color?: V2Color }
  | { type: 'image'; source: { asset: string } | { bind: string }; fit?: 'fit' | 'fill' }
  | { type: 'time'; hourCycle?: V2Expression }
  | { type: 'date'; style: 'long' | 'short' }
  | { type: 'repeat'; items: { bind: string }; limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; template: V2WidgetNode }
  | { type: 'gridRepeat'; items: { bind: string }; limit: number; flow: 'row' | 'column'; lines: number; gap?: number; cell: V2WidgetNode }
  | { type: 'shape'; shape: 'rect' | 'roundedSquare' | 'circle' | 'capsule'; fill: V2Color }
  | { type: 'ring'; value: V2Expression; color?: V2Color }
  | { type: 'bar'; value: V2Expression; axis?: 'horizontal' | 'vertical'; color?: V2Color }
  | { type: 'sparkline'; points: { bind: string }; limit: number; color?: V2Color }
  | { type: 'chart'; kind: 'line' | 'bar' | 'heatmap'; series: { bind: string }; limit: number; color?: V2Color }
  | ({ type: 'toggle'; value: V2Expression } & Control)
  | ({ type: 'button'; label?: V2Expression; icon?: { name: V2IconName } | { asset: string }; args?: Record<string, V2Expression> } & Control)
  | ({ type: 'slider' | 'stepper'; value: V2Expression; min: number; max: number; step: number } & Control)
  | { type: 'slot'; slot: string }
)

const iconRef = z.union([z.strictObject({ name: z.enum(v2IconNames, { error: 'Use a name from the Haku icon set (v2IconNames), or bundle the icon in assets.' }) }), z.strictObject({ asset: key })])
const common = {
  id: key.optional(),
  when: expression.optional(),
  accent: z.boolean().optional(),
  priority: z.enum(['required', 'preferred', 'optional']).optional(),
  transition: transition.optional(),
}
const control = { input: key, action: key }
const node: z.ZodType<V2WidgetNode> = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({
    ...common, type: z.literal('stack'), axis: z.enum(['vertical', 'horizontal']).optional(), gap: gap.optional(),
    align: z.enum(['start', 'center', 'end', 'stretch']).optional(), justify: z.enum(['start', 'center', 'end', 'between']).optional(),
    children: z.array(node).min(1).max(32),
  }),
  z.strictObject({ ...common, type: z.literal('grid'), columns: z.int().min(1).max(12), gap: gap.optional(), children: z.array(node).min(1).max(48) }),
  z.strictObject({ ...common, type: z.literal('overlay'), children: z.array(node).min(2).max(3) }),
  z.strictObject({ ...common, type: z.literal('spacer') }),
  z.strictObject({
    ...common, type: z.literal('text'), text: expression, role: typeRole, weight: z.enum(['regular', 'medium', 'bold']).optional(),
    lines: z.int().min(1).max(4).optional(), color: color.optional(),
  }),
  z.strictObject({ ...common, type: z.literal('value'), value: expression, unit: expression.optional(), role: typeRole.optional(), tabular: z.boolean().optional(), color: color.optional() }),
  z.strictObject({ ...common, type: z.literal('icon'), icon: iconRef, color: color.optional() }),
  z.strictObject({ ...common, type: z.literal('image'), source: imageSource, fit: z.enum(['fit', 'fill']).optional() }),
  z.strictObject({ ...common, type: z.literal('time'), hourCycle: expression.optional() }),
  z.strictObject({ ...common, type: z.literal('date'), style: z.enum(['long', 'short']) }),
  z.strictObject({
    ...common, type: z.literal('repeat'), items, limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems),
    axis: z.enum(['vertical', 'horizontal']).optional(), gap: gap.optional(), template: node,
  }),
  z.strictObject({
    ...common, type: z.literal('gridRepeat'), items, limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems),
    flow: z.enum(['row', 'column']), lines: z.int().min(1).max(64), gap: gap.optional(), cell: node,
  }),
  z.strictObject({ ...common, type: z.literal('shape'), shape: z.enum(['rect', 'roundedSquare', 'circle', 'capsule']), fill: color }),
  z.strictObject({ ...common, type: z.literal('ring'), value: expression, color: color.optional() }),
  z.strictObject({ ...common, type: z.literal('bar'), value: expression, axis: z.enum(['horizontal', 'vertical']).optional(), color: color.optional() }),
  z.strictObject({ ...common, type: z.literal('sparkline'), points: items, limit: z.int().min(2).max(v2WidgetBudgets.maxRepeatItems), color: color.optional() }),
  z.strictObject({
    ...common, type: z.literal('chart'), kind: z.enum(['line', 'bar', 'heatmap']), series: items,
    limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems), color: color.optional(),
  }),
  z.strictObject({ ...common, ...control, type: z.literal('toggle'), value: expression }),
  z.strictObject({
    ...common, ...control, type: z.literal('button'), label: expression.optional(), icon: iconRef.optional(),
    args: z.record(key, expression).refine(args => Object.keys(args).length <= 8, 'A button passes at most 8 arguments.').optional(),
  }),
  z.strictObject({ ...common, ...control, type: z.literal('slider'), value: expression, min: z.number(), max: z.number(), step: z.number().positive() }),
  z.strictObject({ ...common, ...control, type: z.literal('stepper'), value: expression, min: z.number(), max: z.number(), step: z.number().positive() }),
  z.strictObject({ ...common, type: z.literal('slot'), slot: key }),
]))

const background = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('system') }),
  z.strictObject({ kind: z.literal('color'), color: z.strictObject({ palette: key }) }),
  z.strictObject({ kind: z.literal('gradient'), from: z.strictObject({ palette: key }), to: z.strictObject({ palette: key }), angle: z.int().min(0).max(359).optional() }),
  z.strictObject({ kind: z.literal('image'), source: imageSource }),
])

const layout = z.strictObject({
  footprint: footprintKey,
  root: node,
  ambient: node.optional(),
  interactive: node.optional(),
  slots: z.record(key, z.strictObject({ footprint: footprintKey })).refine(slots => Object.keys(slots).length <= 8, 'A Full Page layout declares at most 8 slots.').optional(),
})

const structure = z.strictObject({
  formatVersion: z.literal(2),
  key: z.string().max(128).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/),
  release: boundedText(64),
  title: boundedText(120),
  inputs: z.record(key, z.strictObject({ capability: capabilityName })).refine(inputs => Object.keys(inputs).length <= 32, 'A widget declares at most 32 inputs.'),
  settingDefaults: z.record(key, scalar).refine(settings => Object.keys(settings).length <= 32, 'A widget declares at most 32 settings.'),
  palette: z.record(key, z.strictObject({ light: hex, dark: hex })).refine(palette => Object.keys(palette).length <= 16, 'A palette holds at most 16 colours.').optional(),
  container: z.strictObject({ shape: z.enum(['standard', 'capsule']).optional(), background: background.optional() }).optional(),
  assets: z.strictObject({
    icons: z.record(key, z.string().min(1).max(v2WidgetBudgets.maxIconBytes)).refine(icons => Object.keys(icons).length <= v2WidgetBudgets.maxIcons,
      `A package bundles at most ${v2WidgetBudgets.maxIcons} icons.`).optional(),
    images: z.record(key, z.strictObject({ path: z.string().max(256).regex(/^assets\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/) })).optional(),
  }).optional(),
  layouts: z.array(layout).min(1).max(16),
})

export type V2WidgetPackage = z.infer<typeof structure>
export type V2WidgetLayout = V2WidgetPackage['layouts'][number]

// Contrast (WCAG relative luminance).
function luminance(value: string) {
  const channel = (offset: number) => {
    const c = parseInt(value.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

function iconIsSafe(svg: string) {
  return /^\s*<svg[\s>]/i.test(svg) && !/<script|<foreignObject|\son[a-z]+\s*=|javascript:|(?:xlink:)?href\s*=\s*["'](?!#)/i.test(svg)
}

type Issue = (path: (string | number)[], message: string) => void

function checkPackage(manifest: V2WidgetPackage, capabilities: V2CapabilityRegistry, invalid: Issue) {
  const inputs = manifest.inputs
  for (const [name, input] of Object.entries(inputs)) {
    if (!Object.hasOwn(capabilities, input.capability)) invalid(['inputs', name, 'capability'], `Unknown capability ${input.capability}.`)
  }
  const palette = manifest.palette ?? {}
  const icons = manifest.assets?.icons ?? {}
  const images = manifest.assets?.images ?? {}
  for (const [name, svg] of Object.entries(icons)) {
    if (!iconIsSafe(svg)) invalid(['assets', 'icons', name], 'Icons must be plain SVG without scripts, event handlers or external links.')
  }

  const seen = new Set<string>()
  const capsule = manifest.container?.shape === 'capsule'
  manifest.layouts.forEach((layout, index) => {
    const path = ['layouts', index]
    if (seen.has(layout.footprint)) invalid([...path, 'footprint'], `Declare footprint ${layout.footprint} once.`)
    seen.add(layout.footprint)
    if (layout.footprint !== 'full') {
      const { cols, rows } = parseFootprint(layout.footprint)
      if (cols > 12 || rows > 12) invalid([...path, 'footprint'], 'A widget footprint is at most 12 cells in each direction.')
      if (capsule && cols !== 1 && rows !== 1) invalid([...path, 'footprint'], 'A capsule widget only supports one-row or one-column footprints.')
      if (layout.slots) invalid([...path, 'slots'], 'Only Full Page layouts declare slots.')
    }
    const slots = new Set(Object.keys(layout.slots ?? {}))
    for (const variant of ['root', 'ambient', 'interactive'] as const) {
      const tree = layout[variant]
      if (tree) checkTree(tree, [...path, variant], layout.footprint, slots)
    }
  })

  if (manifest.container?.background) {
    const bg = manifest.container.background
    const refs: [string, string][] = bg.kind === 'color' ? [['color', bg.color.palette]] : bg.kind === 'gradient' ? [['from', bg.from.palette], ['to', bg.to.palette]] : []
    for (const [field, name] of refs) {
      if (!Object.hasOwn(palette, name)) invalid(['container', 'background', field], `Declare ${name} in the palette.`)
    }
    if (bg.kind === 'image' && 'asset' in bg.source && !Object.hasOwn(images, bg.source.asset)) {
      invalid(['container', 'background', 'source', 'asset'], `Declare image ${bg.source.asset} in assets.`)
    }
  }

  function textBackground(appearance: 'light' | 'dark') {
    const bg = manifest.container?.background
    const entry = bg?.kind === 'color' ? palette[bg.color.palette] : undefined
    return entry ? entry[appearance] : referenceSurface[appearance]
  }

  function checkColor(value: V2Color | undefined, path: (string | number)[], ctx: Ctx, minContrast: number | null) {
    if (value === undefined || typeof value === 'string') return
    const name = 'palette' in value ? value.palette : typeof value.ramp === 'object' ? value.ramp.palette : null
    if (name !== null && !Object.hasOwn(palette, name)) {
      invalid(path, `Declare ${name} in the palette.`)
      return
    }
    if ('ramp' in value) checkExpression(value.step, [...path, 'step'], ctx)
    const entry = name === null ? undefined : palette[name]
    if (entry && minContrast !== null && 'palette' in value) {
      for (const appearance of ['light', 'dark'] as const) {
        const ratio = contrastRatio(entry[appearance], textBackground(appearance))
        if (ratio < minContrast) {
          invalid(path, `Palette colour ${name} has ${ratio.toFixed(2)}:1 contrast in ${appearance} appearance; text needs at least ${minContrast}:1.`)
        }
      }
    }
  }

  type Ctx = { inRepeat: boolean }
  function checkExpression(value: V2Expression, path: (string | number)[], ctx: Ctx) {
    let operations = 0
    function visit(expr: V2Expression, at: (string | number)[]) {
      if (expr === null || typeof expr !== 'object') return
      operations += 1
      if ('bind' in expr) {
        checkBind(expr.bind, at, ctx)
        return
      }
      if (expr.op === 'not') visit(expr.arg, [...at, 'arg'])
      else if ('args' in expr) expr.args.forEach((arg, i) => visit(arg, [...at, 'args', i]))
      else visit(expr.value, [...at, 'value'])
      if (expr.op === 'scale' && expr.domain[0] >= expr.domain[1]) invalid([...at, 'domain'], 'A scale domain runs from a lower to a higher number.')
      if (expr.op === 'clamp' && expr.min > expr.max) invalid([...at, 'min'], 'Clamp min must not exceed max.')
    }
    visit(value, path)
    if (operations > v2WidgetBudgets.maxExpressionOperations) {
      invalid(path, `An expression may use at most ${v2WidgetBudgets.maxExpressionOperations} operations; this one uses ${operations}.`)
    }
  }

  function checkBind(bind: string, path: (string | number)[], ctx: Ctx) {
    const [root = '', field] = bind.split('.')
    if (root === 'item' || root === 'index') {
      if (!ctx.inRepeat) invalid(path, `${root} is only available inside a repeat.`)
      return
    }
    if (root === 'setting') {
      if (!field || !Object.hasOwn(manifest.settingDefaults, field)) invalid(path, `Declare setting ${field ?? ''} in settingDefaults.`)
      return
    }
    if (!Object.hasOwn(inputs, root)) {
      invalid(path, `Bind to a declared input, setting.<name>, or item inside a repeat; ${root} is not declared.`)
      return
    }
    const capability = inputs[root]?.capability ?? ''
    const contract = capabilities[capability]
    if (contract && field !== undefined && !contract.fields.includes(field)) {
      invalid(path, `${capability} has no field ${field}.`)
    }
  }

  function checkControl(input: string, action: string, path: (string | number)[]) {
    if (!Object.hasOwn(inputs, input)) {
      invalid([...path, 'input'], 'Declare the resource input in inputs.')
      return
    }
    const capability = inputs[input]?.capability ?? ''
    const contract = capabilities[capability]
    if (contract && !contract.actions.includes(action)) {
      invalid([...path, 'action'], `${capability} has no action ${action}.`)
    }
  }

  function checkTree(tree: V2WidgetNode, path: (string | number)[], footprint: string, slots: Set<string>) {
    let nodes = 0
    let rendered = 0
    const ids = new Set<string>()
    function visit(item: V2WidgetNode, at: (string | number)[], depth: number, ctx: Ctx, multiplier: number) {
      nodes += 1
      rendered += multiplier
      if (depth === v2WidgetBudgets.maxDepth + 1) invalid(at, `A layout may nest at most ${v2WidgetBudgets.maxDepth} levels.`)
      if (item.id !== undefined) {
        if (ids.has(item.id)) invalid([...at, 'id'], `Node id ${item.id} is used twice in this layout.`)
        ids.add(item.id)
      }
      if (item.when !== undefined) checkExpression(item.when, [...at, 'when'], ctx)
      switch (item.type) {
        case 'stack': case 'grid': case 'overlay':
          item.children.forEach((child, i) => visit(child, [...at, 'children', i], depth + 1, ctx, multiplier))
          return
        case 'repeat':
          checkBind(item.items.bind, [...at, 'items'], ctx)
          visit(item.template, [...at, 'template'], depth + 1, { inRepeat: true }, multiplier * item.limit)
          return
        case 'gridRepeat':
          checkBind(item.items.bind, [...at, 'items'], ctx)
          visit(item.cell, [...at, 'cell'], depth + 1, { inRepeat: true }, multiplier * item.limit)
          return
        case 'text':
          checkExpression(item.text, [...at, 'text'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, item.role === 'display' || item.role === 'title' ? 3 : 4.5)
          return
        case 'value':
          checkExpression(item.value, [...at, 'value'], ctx)
          if (item.unit !== undefined) checkExpression(item.unit, [...at, 'unit'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, 3)
          return
        case 'icon':
          if ('asset' in item.icon && !Object.hasOwn(icons, item.icon.asset)) invalid([...at, 'icon', 'asset'], `Declare icon ${item.icon.asset} in assets.`)
          checkColor(item.color, [...at, 'color'], ctx, 3)
          return
        case 'image':
          if ('asset' in item.source && !Object.hasOwn(images, item.source.asset)) invalid([...at, 'source', 'asset'], `Declare image ${item.source.asset} in assets.`)
          if ('bind' in item.source) checkBind(item.source.bind, [...at, 'source'], ctx)
          return
        case 'time':
          if (item.hourCycle !== undefined) checkExpression(item.hourCycle, [...at, 'hourCycle'], ctx)
          return
        case 'shape':
          checkColor(item.fill, [...at, 'fill'], ctx, null)
          return
        case 'ring': case 'bar':
          checkExpression(item.value, [...at, 'value'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'sparkline':
          checkBind(item.points.bind, [...at, 'points'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'chart':
          checkBind(item.series.bind, [...at, 'series'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'toggle':
          checkControl(item.input, item.action, at)
          checkExpression(item.value, [...at, 'value'], ctx)
          return
        case 'button':
          checkControl(item.input, item.action, at)
          if (item.label !== undefined) checkExpression(item.label, [...at, 'label'], ctx)
          if (item.icon && 'asset' in item.icon && !Object.hasOwn(icons, item.icon.asset)) invalid([...at, 'icon', 'asset'], `Declare icon ${item.icon.asset} in assets.`)
          for (const [name, arg] of Object.entries(item.args ?? {})) checkExpression(arg, [...at, 'args', name], ctx)
          return
        case 'slider': case 'stepper':
          checkControl(item.input, item.action, at)
          checkExpression(item.value, [...at, 'value'], ctx)
          if (item.min >= item.max) invalid([...at, 'min'], `A ${item.type} runs from a lower min to a higher max.`)
          return
        case 'slot':
          if (!slots.has(item.slot)) invalid([...at, 'slot'], `Declare slot ${item.slot} in this layout's slots.`)
          return
        case 'spacer': case 'date':
          return
      }
    }
    visit(tree, path, 1, { inRepeat: false }, 1)
    const budget = v2NodeBudget(footprint)
    if (nodes > budget) invalid(path, `The ${footprint} layout has ${nodes} nodes; its budget is ${budget}.`)
    if (rendered > v2WidgetBudgets.maxRenderedNodesPerLayout) {
      invalid(path, `The ${footprint} layout renders up to ${rendered} nodes with repeats; the budget is ${v2WidgetBudgets.maxRenderedNodesPerLayout}.`)
    }
  }
}

// The validator for a given capability registry: standard capabilities plus those an extension defines.
// Reject deeply nested input before the recursive schema walks it.
const maxRawDepth = 64
function withinRawDepth(value: unknown) {
  const stack: [unknown, number][] = [[value, 1]]
  while (stack.length) {
    const [item, depth] = stack.pop()!
    if (depth > maxRawDepth) return false
    if (item && typeof item === 'object') for (const child of Object.values(item)) stack.push([child, depth + 1])
  }
  return true
}

export function v2WidgetPackageSchemaFor(capabilities: V2CapabilityRegistry = v2StandardCapabilities) {
  return z.unknown().refine(withinRawDepth, `A widget package may nest at most ${maxRawDepth} levels of JSON.`).pipe(structure).superRefine((manifest, ctx) => {
    checkPackage(manifest, capabilities, (path, message) => ctx.addIssue({ code: 'custom', path, message }))
  })
}

export const v2WidgetPackageSchema = v2WidgetPackageSchemaFor()

// The footprints a package supports, for Studio and publish checks.
export function v2Footprints(manifest: V2WidgetPackage) {
  return manifest.layouts.map(layout => layout.footprint === 'full' ? 'full' as const : parseFootprint(layout.footprint))
}

/** The grid footprints a package supports, without Full Page. */
export function v2GridFootprints(manifest: V2WidgetPackage): { cols: number; rows: number }[] {
  return manifest.layouts.flatMap(layout => layout.footprint === 'full' ? [] : [parseFootprint(layout.footprint)])
}
