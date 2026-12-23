// The More drawer (ADR-039) for widgets. Each row is checked, and drawn, as the control of the same name, so a drawer row
// and a tile control obey one set of binding, argument and policy rules.
import { v2ValueValidator } from '../v2-capabilities.ts'
import type { WidgetDiagnostic, WidgetDrawer, WidgetDrawerChoice, WidgetDrawerRow, WidgetManifest, WidgetNode, WidgetRegistry, WidgetScalar } from './types.ts'
import { conditionMatches, readBinding } from './bindings.ts'
import { pointerPart, widgetChoiceBudgets } from './wire.ts'

/** A choice of up to this many options draws as a track; past it, as a select row that opens a list page. */
export const drawerTrackLimit = 5
/** How many switches a toggles row shows in place before Show all. */
export const drawerTogglesShown = 8

/** The tile control a choice, toggle, stepper or level row draws and validates as. */
export function drawerRowControl(row: Exclude<WidgetDrawerRow, { kind: 'pair' | 'toggles' }>): WidgetNode {
  const { label, value, action, arg, policy, when } = row
  const common = { label, value, action, arg, ...(policy ? { policy } : {}), ...(when ? { when } : {}) }
  switch (row.kind) {
    case 'choice': return { type: 'choice', ...common, options: row.options, limit: widgetChoiceBudgets.maxOptions,
      ...(row.labels ? { labels: row.labels } : {}), ...(row.icons ? { icons: row.icons } : {}), ...(row.reported ? { reported: row.reported } : {}),
      ...(row.owner ? { owner: row.owner } : {}), ...(row.exclude ? { exclude: row.exclude } : {}) }
    case 'toggle': return { type: 'toggle', ...common }
    case 'stepper': return { type: 'stepper', ...common, domain: row.domain }
    case 'level': return { type: 'range', ...common, min: row.min, max: row.max, step: row.step, track: 'bar',
      ...(row.limits ? { limits: row.limits } : {}) }
  }
}

/** The fields a toggles row reads for each item, as a list whose row reads them. Its action is checked on its own. */
function togglesList(row: Extract<WidgetDrawerRow, { kind: 'toggles' }>): WidgetNode {
  const refs = Object.values(row.args ?? {}).filter(arg => typeof arg === 'object')
  return {
    type: 'fitList', source: row.items, limit: 1, ...(row.when ? { when: row.when } : {}),
    row: { type: 'text', text: row.itemLabel, when: [{ field: row.value, equals: true }, ...refs.map(field => ({ field, present: true }))] },
  }
}

function rowNode(row: WidgetDrawerRow): WidgetNode {
  if (row.kind === 'pair') return { type: 'row', children: row.rows.map(half => drawerRowControl(half as WidgetDrawerChoice)), ...(row.when ? { when: row.when } : {}) }
  if (row.kind === 'toggles') return togglesList(row)
  return drawerRowControl(row)
}

/** The drawer as one layout tree: a column per section, a node per row. */
function drawerTree(drawer: WidgetDrawer): WidgetNode {
  return { type: 'column', children: drawer.sections.map(section => ({
    type: 'column', children: section.rows.map(rowNode), ...(section.when ? { when: section.when } : {}),
  })) }
}

/** Map a path inside the drawer tree back to the drawer's own fields. */
function drawerPath(path: string, drawer: WidgetDrawer, base: string): string {
  const match = new RegExp('^' + base + '/children/(\\d+)(?:/children/(\\d+)(?:/children/(\\d+))?)?(.*)$').exec(path)
  if (!match) return '/drawer'
  const [, s, r, h, rest = ''] = match
  let at = '/drawer/sections/' + s
  if (r === undefined) return at + rest
  at += '/rows/' + r
  const row = drawer.sections[Number(s)]?.rows[Number(r)]
  if (h !== undefined) at += '/rows/' + h
  if (row?.kind === 'toggles') {
    const fields = /^\/row\/when\/(\d+)\/field$/.exec(rest)
    if (rest === '/source') return at + '/items'
    if (rest.startsWith('/row/text')) return at + '/itemLabel'
    if (fields) {
      const index = Number(fields[1])
      if (index === 0) return at + '/value'
      const key = Object.entries(row.args ?? {}).filter(([, arg]) => typeof arg === 'object')[index - 1]?.[0]
      return at + '/args/' + pointerPart(key ?? '')
    }
    return at + rest
  }
  return at + rest
}

type Check = (manifest: WidgetManifest, registry: WidgetRegistry) => WidgetDiagnostic[]

/**
 * Check a drawer's rows as the controls they draw, through the layout checker, then the parts only a drawer has: a
 * toggles row's action takes its item arguments and one boolean it switches.
 */
export function checkDrawer(manifest: WidgetManifest, registry: WidgetRegistry, check: Check): WidgetDiagnostic[] {
  const drawer = manifest.drawer
  if (!drawer) return []
  const base = '/layouts/0/root'
  const issues = check({ ...manifest, layouts: [{ footprint: 'drawer', root: drawerTree(drawer) }] }, registry)
    .filter(issue => issue.path.startsWith(base))
    .map(({ footprint: _, ...issue }) => ({ ...issue, path: drawerPath(issue.path, drawer, base) }))
  if (drawer.title !== undefined && typeof drawer.title === 'object') {
    const titled = check({ ...manifest, layouts: [{ footprint: 'drawer', root: { type: 'text', text: drawer.title } }] }, registry)
      .filter(issue => issue.path.startsWith(base))
    for (const { footprint: _, ...issue } of titled) issues.push({ ...issue, path: '/drawer/title' })
  }
  drawer.sections.forEach((section, s) => section.rows.forEach((row, r) => {
    if (row.kind !== 'toggles') return
    const at = '/drawer/sections/' + s + '/rows/' + r
    const fail = (code: string, path: string, expected: string, actual: string, hint: string) =>
      issues.push({ phase: 'semantic', severity: 'error', code, path, expected, actual, hint })
    const input = Object.hasOwn(manifest.inputs, row.action.input) ? manifest.inputs[row.action.input] : undefined
    const contract = input && Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
    const args = contract && Object.hasOwn(contract.actions, row.action.name) ? contract.actions[row.action.name]!.args : undefined
    const switched = args && Object.hasOwn(args.properties, row.arg) ? args.properties[row.arg] : undefined
    const given = row.args ?? {}
    if (!args || switched?.type !== 'boolean' || Object.hasOwn(given, row.arg) ||
        args.required?.some(key => key !== row.arg && !Object.hasOwn(given, key)) ||
        Object.keys(given).some(key => !Object.hasOwn(args.properties, key))) {
      fail('ACTION_ARGUMENT', at + '/arg', 'one boolean argument it switches, the rest given in args',
        row.action.input + '.' + row.action.name + '.' + row.arg, 'Check the declared action, its arguments and args.')
      return
    }
    const literals = Object.fromEntries(Object.entries(given).filter(([, arg]) => typeof arg !== 'object'))
    const literalSchema = { ...args, required: [] }
    if (Object.keys(literals).length && !v2ValueValidator(literalSchema).safeParse(literals).success)
      fail('ACTION_ARGUMENT', at + '/args', 'registered command arguments', Object.keys(literals).join(', '), 'Use literal values the action takes.')
    if (!row.items.ref.startsWith(row.action.input + '.'))
      fail('ACTION_INPUT', at + '/items', row.action.input, row.items.ref, 'Bind the list and the action to the same input.')
  }))
  return issues
}

/**
 * The controls a drawer offers, for a host that checks each command against what the widget can send. With a scope,
 * only rows whose `when` (and section's) holds; a toggles row becomes one fixed-argument button per item and state.
 * Without one, every row, so a publication can grant the actions the drawer uses.
 */
export function drawerControls(drawer: WidgetDrawer | undefined, scope?: Record<string, unknown>): WidgetNode[] {
  if (!drawer) return []
  const shown = (when: Parameters<typeof conditionMatches>[0]) => !scope || conditionMatches(when, scope)
  return drawer.sections.flatMap(section => !shown(section.when) ? [] : section.rows.flatMap((row): WidgetNode[] => {
    if (!shown(row.when)) return []
    if (row.kind === 'pair') return row.rows.filter(half => shown(half.when)).map(half => drawerRowControl(half))
    if (row.kind !== 'toggles') return [drawerRowControl(row)]
    const button = (args: Record<string, WidgetScalar>): WidgetNode => ({ type: 'button', label: row.label, action: row.action, args })
    if (!scope) return [button({})]
    const items = readBinding(row.items, scope)
    if (!Array.isArray(items)) return []
    return items.slice(0, 64).flatMap(item => {
      const local = { ...scope, $item: item }
      const args = Object.fromEntries(Object.entries(row.args ?? {}).map(([name, arg]) => [name, readBinding(arg, local)]))
      if (Object.values(args).some(value => !['string', 'number', 'boolean'].includes(typeof value))) return []
      return [true, false].map(on => button({ ...args as Record<string, WidgetScalar>, [row.arg]: on }))
    })
  }))
}
