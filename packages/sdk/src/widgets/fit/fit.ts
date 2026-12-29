// Build-time fit check for widgets (HAK-295 follow-up, replaces publish-time measurement). It draws a widget in a
// headless Chromium at every layout it declares: tiles on the grid each named display shape generates at every display
// zoom, in both orientations, and pages at the smallest shapes of each size class (doc 32). Each target is drawn in
// both variants, from the widget's preview data and from that data with every text field at its longest.
//
// Built-ins fail CI on a finding (dev/widgets/build-builtins.mjs). The SDK CLI prints findings as warnings when an author
// builds a widget. Nothing here runs when a household publishes: a display never refuses a widget for its fit.
import { availableParallelism } from 'node:os'
import {
  widgetFootprintCorners, isFootprintGroup,
  widgetLayoutFor, widgetPageShapes, widgetPageSizes, widgetPagePresets, widgetTileGeometry, standardRegistry,
  type WidgetManifest, type WidgetPageSize, type WidgetRegistry,
} from '@haku/contracts/widgets'
import { pageAssets } from '../../pages.ts'
import { fitData, type FitData } from './data.ts'

export const fitVariants = ['interactive', 'ambient'] as const
type Orientation = 'landscape' | 'portrait'

/** The look every target shares. Layout does not change with theme, so one theme is enough. */
const profile = {
  locale: 'en-GB', hourCycle: 'h23', firstWeekday: 1, theme: 'dark', tinted: false, keyColor: '#28C697',
  surface: 'solid', cornerScale: 1, font: 'sans', lowPower: false, reducedMotion: false, direction: 'ltr', units: 'auto',
} as const

export type FitTarget = {
  footprint: string
  /** Where the size came from: a display shape and zoom for a tile, a size class shape for a page. */
  screen: string
  orientation: Orientation
  displayZoom: number
  pageSize?: WidgetPageSize
  env: Record<string, unknown> & { width: number; height: number; zoom: number; pitch: number; orientation: Orientation }
}

export type FitFinding = {
  key: string
  footprint: string
  screen: string
  orientation: Orientation
  displayZoom: number
  pageSize?: WidgetPageSize
  variant: typeof fitVariants[number]
  data: FitData
  status: string
  path: string
  available: { width: number; height: number }
  required: { width: number; height: number }
}

type Report = Pick<FitFinding, 'status' | 'path' | 'available' | 'required'> & {
  /** Content drawn at no size (HAK-624): the smallest size it needs, and the size it has. */
  collapsed: Pick<FitFinding, 'path' | 'available' | 'required'>[]
}

/** Every size a footprint is checked at. Tiles that come out the same size on two shapes are checked once. */
export function fitTargets(manifest: Pick<WidgetManifest, 'layouts'>, footprint: string): FitTarget[] {
  const targets: FitTarget[] = []
  const seen = new Set<string>()
  if (footprint === 'page') {
    // A page renders at real size, so zoom only moves a display between size classes: each class is checked at its
    // smallest shapes, where its layout has the least room. A class showing the same layout as the one below is skipped.
    for (const orientation of ['landscape', 'portrait'] as const) {
      let below: unknown
      for (const size of widgetPageSizes) {
        const layout = widgetLayoutFor(manifest.layouts, 'page', orientation, size)
        if (!layout || layout === below) continue
        below = layout
        for (const shape of widgetPageShapes[size]) {
          const [width, height] = orientation === 'landscape' ? [shape.width, shape.height] : [shape.height, shape.width]
          targets.push({ footprint, screen: `${size} ${width}×${height}`, orientation, displayZoom: 100, pageSize: size,
            env: { ...profile, orientation, pageSize: size, width, height, zoom: 100, pitch: 80 } })
        }
      }
    }
    return targets
  }
  // Doc 36: a range is checked at its corners and a list at each of its sizes, as the placed sizes they are.
  if (isFootprintGroup(footprint)) return widgetFootprintCorners(footprint).flatMap(corner => fitTargets(manifest, corner))
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  for (const preset of widgetPagePresets) {
    for (const orientation of ['landscape', 'portrait'] as const) {
      const [widthCssPx, heightCssPx] = orientation === 'landscape' ? [preset.width, preset.height] : [preset.height, preset.width]
      for (const geometry of widgetTileGeometry({ widthCssPx, heightCssPx }, cols, rows)) {
        const id = [orientation, geometry.width, geometry.height, geometry.zoom].join()
        if (seen.has(id)) continue
        seen.add(id)
        targets.push({ footprint, screen: preset.label, orientation, displayZoom: geometry.displayZoom,
          env: { ...profile, orientation, width: geometry.width, height: geometry.height, zoom: geometry.zoom, pitch: geometry.pitch } })
      }
    }
  }
  return targets
}

type Page = { evaluate<T>(fn: (input: never) => T | Promise<T>, input: unknown): Promise<T> }
export type FitChecker = { check(manifest: WidgetManifest, registry?: WidgetRegistry): Promise<FitFinding[]>; close(): Promise<void> }

/**
 * A headless Chromium: HAKU_FIT_BROWSER names one; otherwise Playwright's own, else an installed Google Chrome.
 * Throws when none can start, so a caller can say the check was skipped.
 */
async function launch(executablePath = process.env.HAKU_FIT_BROWSER || undefined) {
  const { chromium } = await import('playwright-core')
  if (executablePath) return chromium.launch({ executablePath, headless: true })
  try { return await chromium.launch({ headless: true }) }
  catch { return chromium.launch({ channel: 'chrome', headless: true }) }
}

/** Starts a fit checker: one browser page, network blocked, reused for every widget. */
export async function startFitChecker(options: { executablePath?: string } = {}): Promise<FitChecker> {
  const [{ js, css }, browser] = await Promise.all([pageAssets('fit'), launch(options.executablePath)])
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 1, viewport: { width: 2000, height: 1200 } })
    await page.route('**/*', route => route.abort())
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addStyleTag({ content: css })
    await page.addScriptTag({ content: js })
    const draw = (input: unknown) => (page as unknown as Page).evaluate(
      (value: never) => (window as unknown as { fitTargets(input: unknown): Promise<Report[]> }).fitTargets(value), input)
    return {
      async check(manifest, registry = standardRegistry) {
        const findings: FitFinding[] = []
        for (const footprint of [...new Set(manifest.layouts.map(layout => layout.footprint))]) {
          const groups = new Map<string, FitTarget[]>()
          for (const target of fitTargets(manifest, footprint)) groups.set(target.footprint, [...groups.get(target.footprint) ?? [], target])
          for (const [placed, targets] of groups) for (const data of fitData) for (const variant of fitVariants) {
            const reports = await draw({ manifest, registry, footprint: placed, data, targets: targets.map(({ env }) => ({ variant, env })) })
            if (reports.length !== targets.length) throw Error('The fit check lost a tile: ' + manifest.key + ' ' + placed)
            for (const [index, report] of reports.entries()) {
              const { env, ...target } = targets[index]!
              const { collapsed, ...overflow } = report
              for (const { status, path, available, required } of [
                ...(overflow.status === 'ok' ? [] : [overflow]), ...collapsed.map(item => ({ status: 'CONTENT_COLLAPSED', ...item })),
              ]) findings.push({ key: manifest.key, ...target, variant, data, status, path, available, required })
            }
          }
        }
        return findings
      },
      close: () => browser.close(),
    }
  } catch (error) {
    await browser.close()
    throw error
  }
}

/** No Chromium could start, so nothing was checked. */
export class FitBrowserError extends Error {}

/** Checks several widgets, a few at a time in browsers of their own. Findings come back in the widgets' order. */
export async function checkFits(widgets: readonly WidgetManifest[], registry: WidgetRegistry = standardRegistry): Promise<FitFinding[]> {
  const waiting = [...widgets.entries()]
  const found: FitFinding[][] = widgets.map(() => [])
  const count = Math.min(widgets.length, Math.max(1, availableParallelism() - 1), 4)
  const started = await Promise.allSettled(Array.from({ length: count }, () => startFitChecker()))
  const checkers = started.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  try {
    const failed = started.find(result => result.status === 'rejected')
    if (failed) throw new FitBrowserError(String(failed.reason instanceof Error ? failed.reason.message : failed.reason))
    await Promise.all(checkers.map(async checker => {
      for (let next = waiting.shift(); next; next = waiting.shift()) found[next[0]] = await checker.check(next[1], registry)
    }))
  } finally { await Promise.all(checkers.map(checker => checker.close())) }
  return found.flat()
}

const sizeOf = (box: { width: number; height: number }) => `${Math.round(box.width)}×${Math.round(box.height)}`
const placeOf = (finding: FitFinding) => finding.footprint === 'page'
  ? `page at ${finding.screen} ${finding.orientation}`
  : `${finding.footprint} on ${finding.screen} ${finding.orientation} at ${finding.displayZoom}%`

/** One line per finding, for a terminal or a CI log. */
export function describeFinding(finding: FitFinding) {
  return `${finding.key} ${placeOf(finding)}, ${finding.variant}, ${finding.data} data: ${finding.status} at ${finding.path || '/'} ` +
    `(needs ${sizeOf(finding.required)}, has ${sizeOf(finding.available)})`
}

export type FitProblem = {
  key: string
  /** The element's JSON pointer in its widget: the layout, then the way to the element. */
  path: string
  status: string
  worst: FitFinding
  /** How many drawings (sizes, variants and data) show it. */
  count: number
}

/** How far a finding is from fitting, in px. */
const shortBy = ({ required, available }: FitFinding) => Math.max(required.width - available.width, required.height - available.height)

/** The findings as one problem per element (HAK-627): the same mistake shows at dozens of sizes. Worst first, by widget. */
export function groupFindings(findings: readonly FitFinding[]): FitProblem[] {
  const groups = new Map<string, FitProblem>()
  for (const finding of findings) {
    const id = [finding.key, finding.status, finding.path].join('\n')
    const group = groups.get(id)
    if (!group) groups.set(id, { key: finding.key, path: finding.path, status: finding.status, worst: finding, count: 1 })
    else {
      group.count++
      if (shortBy(finding) > shortBy(group.worst)) group.worst = finding
    }
  }
  const widgets = [...new Set(findings.map(({ key }) => key))]
  return [...groups.values()].sort((a, b) => widgets.indexOf(a.key) - widgets.indexOf(b.key) || shortBy(b.worst) - shortBy(a.worst))
}

/** What an element is, in the author's words: its type, and its text when it has some of its own. */
function elementOf(manifest: WidgetManifest | undefined, path: string) {
  let node: unknown = manifest
  for (const step of path.split('/').slice(1)) node = (node as Record<string, unknown> | undefined)?.[step.replaceAll('~1', '/').replaceAll('~0', '~')]
  const { type, op, text } = (node ?? {}) as { type?: unknown; op?: unknown; text?: unknown }
  const names: Record<string, string> = { fitList: 'list', column: 'vertical stack', row: 'horizontal stack' }
  if (typeof type === 'string') return (names[type] ?? type) + (typeof text === 'string' ? ` “${text}”` : '')
  return typeof op === 'string' ? `${op} modifier` : 'element'
}

/** A problem as a few lines: what is wrong and where in the source, then the worst case and how often it shows. */
export function describeProblem(problem: FitProblem, manifest?: WidgetManifest, source?: string): string[] {
  const { key, path, status, worst, count } = problem
  const layout = manifest?.layouts[Number(path.split('/')[2])]?.footprint ?? worst.footprint
  const over = { width: Math.ceil(worst.required.width - worst.available.width), height: Math.ceil(worst.required.height - worst.available.height) }
  const past = [...(over.width > 0 ? [`${over.width} px too wide`] : []), ...(over.height > 0 ? [`${over.height} px too tall`] : [])].join(' and ')
  const what = status === 'CONTENT_COLLAPSED' ? `is drawn at ${sizeOf(worst.available)} px, too small to see`
    : status === 'REQUIRED_OVERFLOW' ? past ? `is ${past}` : 'has a control something else covers'
      : status === 'FIT_BUDGET' ? 'has too many alternatives to try' : status === 'RENDER_FAILED' ? 'could not be drawn' : status
  return [
    `${key}, ${layout} layout: the ${elementOf(manifest, path)} ${what}`,
    ...(source ? [source] : []),
    `${count === 1 ? 'Only' : 'Worst'} at ${placeOf(worst)}, ${worst.variant}, ${worst.data === 'long' ? 'with its longest text' : 'with the preview’s data'}` +
      (count === 1 ? '' : `. ${count - 1} more ${count === 2 ? 'size or state shows' : 'sizes and states show'} it`),
    `${path || '/'} (${status})`,
  ]
}
