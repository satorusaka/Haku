// What the More drawer (ADR-039) shows right now. Pure, so the rules can be tested without a browser.
import { conditionMatches, drawerTrackLimit, type WidgetDrawer, type WidgetDrawerChoice, type WidgetDrawerRow, type WidgetManifest, type WidgetScalar } from '@haku/contracts/widgets'
import { choiceOptions, optionLabel, type ChoiceOption } from './choice-model.ts'
import { read, type Scope, type WidgetResource } from './model.ts'

export type DrawerOption = ChoiceOption
export { optionLabel }
export type VisibleChoice = { kind: 'choice'; row: WidgetDrawerChoice; options: DrawerOption[]; path: string; section?: string }
export type ToggleItem = { id: string; label: string; isOn: boolean; args: Record<string, WidgetScalar> }
export type VisibleToggles = { kind: 'toggles'; row: Extract<WidgetDrawerRow, { kind: 'toggles' }>; items: ToggleItem[]; path: string; section?: string }
export type VisibleRow = VisibleChoice
  | { kind: 'pair'; halves: [VisibleChoice, VisibleChoice]; path: string }
  | { kind: 'stepper' | 'toggle' | 'level'; row: Extract<WidgetDrawerRow, { kind: 'stepper' | 'toggle' | 'level' }>; path: string }
  | VisibleToggles
export type VisibleSection = { label?: string; rows: VisibleRow[] }

/**
 * A row hides when its device doesn't take its action. Only a ready input says so: while the device is stale or the
 * display offline no actions are reported, and the row stays, disabled, rather than vanishing.
 */
function offered(action: { input: string; name: string }, resources: Record<string, WidgetResource>) {
  const resource = resources[action.input]
  return resource?.availability !== 'ready' || resource.actions.includes(action.name)
}


function toggleItems(row: Extract<WidgetDrawerRow, { kind: 'toggles' }>, scope: Scope): ToggleItem[] {
  const list = read(row.items, scope)
  if (!Array.isArray(list)) return []
  return list.slice(0, 64).flatMap((item, index) => {
    const local = { ...scope, $item: item }
    const label = read(row.itemLabel, local)
    if (typeof label !== 'string' || !label) return []
    const args = Object.fromEntries(Object.entries(row.args ?? {}).map(([name, arg]) => [name, read(arg, local)]))
    if (Object.values(args).some(value => !['string', 'number', 'boolean'].includes(typeof value))) return []
    return [{ id: JSON.stringify(args) === '{}' ? String(index) : JSON.stringify(args), label, isOn: read(row.value, local) === true, args: args as Record<string, WidgetScalar> }]
  })
}

/**
 * The sections and rows to draw: those whose `when` holds, whose action the device takes, and choices with at least
 * one option. A pair with one half left draws that half as a full-width choice; a section with no rows hides.
 */
export function visibleDrawer(drawer: WidgetDrawer, scope: Scope, resources: Record<string, WidgetResource>): VisibleSection[] {
  const choice = (row: WidgetDrawerChoice, path: string, section?: string): VisibleChoice | undefined => {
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
export function drawerTitle(manifest: WidgetManifest, scope: Scope, resources: Record<string, WidgetResource>) {
  const own = manifest.drawer?.title === undefined ? undefined : read(manifest.drawer.title, scope)
  const [first] = Object.keys(manifest.inputs)
  const device = first === undefined ? undefined : resources[first]?.label
  const title = typeof own === 'string' && own.trim() ? own : device?.trim() ? device : manifest.title
  return { title, ...(title === manifest.title ? {} : { subtitle: manifest.title }) }
}

const decimals = (step: number) => { const text = String(step); const dot = text.indexOf('.'); return dot < 0 ? 0 : text.length - dot - 1 }

/**
 * A stepper or level row's value as text: digits follow the row's step, also a step the device reports (a climate's
 * 0.5° reads 24.0° and 21.5°, as in v2), then the unit. A step that isn't a positive number counts as 1.
 */
export function rowNumberText(row: Extract<WidgetDrawerRow, { kind: 'stepper' | 'level' }>, value: unknown, scope: Scope, locale: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const step = row.kind === 'level' ? row.step : read(row.domain.step, scope)
  const digits = typeof step === 'number' && Number.isFinite(step) && step > 0 ? decimals(step) : 0
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value) + (row.unit ?? '')
}
