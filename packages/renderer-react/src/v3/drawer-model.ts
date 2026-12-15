// What the More drawer (ADR-039) shows right now. Pure, so the rules can be tested without a browser.
import { conditionMatches, drawerTrackLimit, type V3Drawer, type V3DrawerChoice, type V3DrawerRow, type V3Manifest, type V3Scalar } from '@haku/contracts/v3'
import { read, type Scope, type V3Resource } from './model.ts'

export type DrawerOption = { value: string; label: string; icon?: string }
export type VisibleChoice = { kind: 'choice'; row: V3DrawerChoice; options: DrawerOption[]; path: string; section?: string }
export type ToggleItem = { id: string; label: string; isOn: boolean; args: Record<string, V3Scalar> }
export type VisibleToggles = { kind: 'toggles'; row: Extract<V3DrawerRow, { kind: 'toggles' }>; items: ToggleItem[]; path: string; section?: string }
export type VisibleRow = VisibleChoice
  | { kind: 'pair'; halves: [VisibleChoice, VisibleChoice]; path: string }
  | { kind: 'stepper' | 'toggle' | 'level'; row: Extract<V3DrawerRow, { kind: 'stepper' | 'toggle' | 'level' }>; path: string }
  | VisibleToggles
export type VisibleSection = { label?: string; rows: VisibleRow[] }

/** An option without a label of its own reads as the device gives it, capitalised and with spaces for underscores. */
export function optionLabel(value: string) {
  const spaced = value.replaceAll('_', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * A row hides when its device doesn't take its action. Only a ready input says so: while the device is stale or the
 * display offline no actions are reported, and the row stays, disabled, rather than vanishing.
 */
function offered(action: { input: string; name: string }, resources: Record<string, V3Resource>) {
  const resource = resources[action.input]
  return resource?.availability !== 'ready' || resource.actions.includes(action.name)
}

function choiceOptions(row: V3DrawerChoice, scope: Scope): DrawerOption[] {
  const list = read(row.options, scope)
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  return list.slice(0, 64).flatMap(value => {
    if (typeof value !== 'string' || seen.has(value)) return []
    seen.add(value)
    const label = row.labels && Object.hasOwn(row.labels, value) ? row.labels[value]! : optionLabel(value)
    const icon = row.icons && Object.hasOwn(row.icons, value) ? row.icons[value] : undefined
    return [{ value, label, ...(icon ? { icon } : {}) }]
  })
}

function toggleItems(row: Extract<V3DrawerRow, { kind: 'toggles' }>, scope: Scope): ToggleItem[] {
  const list = read(row.items, scope)
  if (!Array.isArray(list)) return []
  return list.slice(0, 64).flatMap((item, index) => {
    const local = { ...scope, $item: item }
    const label = read(row.itemLabel, local)
    if (typeof label !== 'string' || !label) return []
    const args = Object.fromEntries(Object.entries(row.args ?? {}).map(([name, arg]) => [name, read(arg, local)]))
    if (Object.values(args).some(value => !['string', 'number', 'boolean'].includes(typeof value))) return []
    return [{ id: JSON.stringify(args) === '{}' ? String(index) : JSON.stringify(args), label, isOn: read(row.value, local) === true, args: args as Record<string, V3Scalar> }]
  })
}

/**
 * The sections and rows to draw: those whose `when` holds, whose action the device takes, and choices with at least
 * one option. A pair with one half left draws that half as a full-width choice; a section with no rows hides.
 */
export function visibleDrawer(drawer: V3Drawer, scope: Scope, resources: Record<string, V3Resource>): VisibleSection[] {
  const choice = (row: V3DrawerChoice, path: string, section?: string): VisibleChoice | undefined => {
    if (!conditionMatches(row.when, scope) || !offered(row.action, resources)) return
    const options = choiceOptions(row, scope)
    return options.length ? { kind: 'choice', row, options, path, ...(section === undefined ? {} : { section }) } : undefined
  }
  return drawer.sections.flatMap((section, s) => {
    if (!conditionMatches(section.when, scope)) return []
    const rows = section.rows.flatMap((row, r): VisibleRow[] => {
      const path = `drawer.${s}.${r}`
      if (!conditionMatches(row.when, scope)) return []
      switch (row.kind) {
        case 'choice': { const item = choice(row, path, section.label); return item ? [item] : [] }
        case 'pair': {
          const [first, second] = row.rows.map((half, i) => choice(half, `${path}.${i}`, section.label))
          if (first && second) return [{ kind: 'pair', halves: [first, second], path }]
          return first ? [first] : second ? [second] : []
        }
        case 'toggles': {
          if (!offered(row.action, resources)) return []
          const items = toggleItems(row, scope)
          return items.length ? [{ kind: 'toggles', row, items, path, ...(section.label === undefined ? {} : { section: section.label }) }] : []
        }
        default: return offered(row.action, resources) ? [{ kind: row.kind, row, path } as VisibleRow] : []
      }
    })
    return rows.length ? [{ ...(section.label === undefined ? {} : { label: section.label }), rows }] : []
  })
}

/** The only row, when the drawer is one long choice: the drawer opens straight on its list. */
export function onlyChoice(sections: VisibleSection[]): VisibleChoice | undefined {
  const rows = sections.flatMap(section => section.rows)
  const [only] = rows
  return rows.length === 1 && only?.kind === 'choice' && only.options.length > drawerTrackLimit ? only : undefined
}

/** The visible choice, or toggles row, at `path`, if it is still there: a list page closes when its row goes away. */
export function findPage(sections: VisibleSection[], path: string): VisibleChoice | VisibleToggles | undefined {
  for (const section of sections) for (const item of section.rows) {
    if ((item.kind === 'choice' || item.kind === 'toggles') && item.path === path) return item
    if (item.kind === 'pair') for (const half of item.halves) if (half.path === path) return half
  }
  return undefined
}

/**
 * The drawer's title: its own `title`, else the name of the device bound to its first input, else the widget's
 * title. The subtitle names the widget when the title doesn't already.
 */
export function drawerTitle(manifest: V3Manifest, scope: Scope, resources: Record<string, V3Resource>) {
  const own = manifest.drawer?.title === undefined ? undefined : read(manifest.drawer.title, scope)
  const [first] = Object.keys(manifest.inputs)
  const device = first === undefined ? undefined : resources[first]?.label
  const title = typeof own === 'string' && own.trim() ? own : device?.trim() ? device : manifest.title
  return { title, ...(title === manifest.title ? {} : { subtitle: manifest.title }) }
}
