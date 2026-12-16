import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { FieldIssue, Orientation } from '@haku/contracts'
import { canonicalJson, chartsIn, historyCapabilityKind, measureChartCost, measureSceneCost, scenesIn, v3PageGeometry, v3TileGeometry, worstCaseComplication } from '@haku/contracts/v3'
import type { V3ComplicationManifest, V3Manifest, V3Registry, V3TileGeometry } from '@haku/contracts/v3'

// Trusted measurement for widget format 3 in the production server (ADR-042 V5, HAK-295). A server-side Chromium
// renders each placed widget with the checked-out renderer and curated fonts at every display zoom on the real grid
// of each orientation the display has, and the server keeps the bounds as evidence. A client never supplies a fit.

const digest = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const v3Variants = ['interactive', 'ambient'] as const

/** What a display looks like when the revision is published: its settings and the household's formats. */
export type V3Profile = {
  locale: string; hourCycle: 'h12' | 'h23'; firstWeekday: number; timeZone: string; now: number
  theme: 'light' | 'dark'; tinted: boolean; keyColor: string; surface: 'solid' | 'glass'; cornerScale: number
  font: 'sans'; lowPower: boolean; reducedMotion: boolean
}
export type V3MeasuredResource = {
  id: string; label: string; capability: string; availability: 'ready' | 'stale' | 'unavailable'
  report: Record<string, unknown> | null; actions: string[]; complete: boolean
}
/** One placed v3 widget: where it sits on each orientation, and the bound resources as they read now. */
export type V3MeasureRequest = {
  instanceId: string
  /** The widget's JSON pointer in the configuration, for issues. */
  path: string
  manifest: V3Manifest
  digest: string
  settings: Record<string, unknown>
  resources: Record<string, V3MeasuredResource>
  /** A Full Page widget's complications by slot (doc 29), measured with each one's worst-case text. */
  complications?: Record<string, V3ComplicationManifest>
  /**
   * A cover page's event kind and the longest page name it can return to (HAK-326): the page layout is measured with
   * the worst-case `$event` and countdown.
   */
  cover?: { kind: string; returnTo: string }
  placements: Array<{ orientation: Orientation; footprint: string; screen: { widthCssPx: number; heightCssPx: number } }>
}
export type V3Target = {
  orientation: Orientation; footprint: string; variant: typeof v3Variants[number]
  geometry: V3TileGeometry
  env: Record<string, unknown> & { width: number; height: number }
}
type LayoutReport = { status: string; path: string; available: { width: number; height: number }; required: { width: number; height: number } }
type Rendered = { scenes: unknown[]; renderMs: number }
/** Renders one widget at one footprint for each target, in the measurement worker. */
export type V3Render = (props: Record<string, unknown>, targets: Array<Pick<V3Target, 'variant' | 'env'>>) => Promise<{ reports: LayoutReport[] } & Rendered>
export type V3Worker = { render: V3Render; rendererDigest: string; browser: string; close(): Promise<void> }
export type V3MeasureResult = { instanceId: string; evidence: Record<string, unknown>; issues: FieldIssue[] }
export type V3Measure = (requests: V3MeasureRequest[], profile: V3Profile, registry: V3Registry) => Promise<V3MeasureResult[]>

/** Every target a placed widget is measured at: each orientation it is placed on, every zoom that fits, both variants. */
export function v3Targets(request: Pick<V3MeasureRequest, 'placements'>, profile: V3Profile): V3Target[] {
  const targets: V3Target[] = []
  for (const { orientation, footprint, screen } of request.placements) {
    if (footprint === 'page') {
      // Doc 32: a Full Page widget fills the screen at real size, so it is measured at each zoom's page in layout units.
      for (const { pageSize, ...geometry } of v3PageGeometry(screen)) {
        for (const variant of v3Variants) {
          targets.push({ orientation, footprint, variant, geometry, env: {
            ...profile, orientation, pageSize, pitch: geometry.pitch, width: geometry.width, height: geometry.height, zoom: geometry.zoom,
          } })
        }
      }
      continue
    }
    const [cols, rows] = footprint.split('x').map(Number) as [number, number]
    for (const geometry of v3TileGeometry(screen, cols, rows)) {
      for (const variant of v3Variants) {
        targets.push({ orientation, footprint, variant, geometry, env: {
          ...profile, orientation, pitch: geometry.pitch, width: geometry.width, height: geometry.height, zoom: geometry.zoom,
        } })
      }
    }
  }
  return targets
}

/** Declared cost of every scene and chart a footprint can show, per scene and summed (HAK-225). */
export function declaredGraphics(manifest: V3Manifest | undefined, footprint: string, registry: V3Registry) {
  const index = manifest?.layouts?.findIndex(layout => layout.footprint === footprint) ?? -1
  const layout = manifest?.layouts?.[index]
  if (!manifest || !layout) return { scenes: [], total: null }
  const branches = (['root', 'ambient', 'interactive'] as const).filter(key => layout[key])
  const scenes: Array<{ path: string; chart?: true; cost: Record<string, number> }> = branches
    .flatMap(key => scenesIn(layout[key]!, '/layouts/' + index + '/' + key))
    .map(({ path, scene }) => ({ path, cost: measureSceneCost(scene) as unknown as Record<string, number> }))
  // Charts are charged at the items each source may carry: the negotiated history maxItems, else the list's schema bound.
  const itemsOf = (ref: string) => {
    const [alias, ...fields] = ref.split('.')
    const input = alias !== undefined && Object.hasOwn(manifest.inputs, alias) ? manifest.inputs[alias] : undefined
    if (input?.history) return { items: input.history.maxItems, history: (historyCapabilityKind as Record<string, string>)[input.capability] }
    let schema = input && Object.hasOwn(registry, input.capability) ? registry[input.capability]!.report as unknown : undefined
    for (const field of fields) schema = (schema as { properties?: Record<string, unknown> } | undefined)?.properties?.[field]
    return { items: (schema as { maxItems?: number } | undefined)?.maxItems ?? 0 }
  }
  const charts = branches.flatMap(key => chartsIn(layout[key]!, '/layouts/' + index + '/' + key))
    .map(({ path, chart }) => ({ path, chart: true as const, cost: measureChartCost(chart, itemsOf as never) as unknown as Record<string, number> }))
  scenes.push(...charts)
  const total = scenes.reduce<Record<string, number> | null>((sum, { cost }) =>
    Object.fromEntries(Object.entries(cost).map(([key, value]) => [key, (sum?.[key] ?? 0) + value])), null)
  return { scenes, total }
}

const label = (target: V3Target) => `${target.orientation} ${target.footprint} at ${target.geometry.displayZoom}% ${target.variant}`

/**
 * Checks the worker's reports against the targets and turns them into evidence and publication issues. Bounds that are
 * missing, or that don't match the tile the target asked for, are invalid evidence and fail the measurement.
 */
export function evaluateV3Evidence(
  request: V3MeasureRequest, profile: V3Profile, registryDigest: string, targets: V3Target[], reports: LayoutReport[],
  worker: Pick<V3Worker, 'rendererDigest' | 'browser'>, rendered: Rendered[] = [], registry: V3Registry = {},
): V3MeasureResult {
  if (!targets.length || reports.length !== targets.length) throw Error('Incomplete measurements')
  const issues: FieldIssue[] = []
  for (const [index, report] of reports.entries()) {
    const target = targets[index]!
    const bounds = [report?.required?.width, report?.required?.height, report?.available?.width, report?.available?.height]
    if (!bounds.every(Number.isFinite)) throw Error('Invalid bounds')
    // Layout snaps to device pixels, so a tile can come out a fraction of a pixel off the grid's exact width.
    if (Math.abs(report.available.width - target.env.width) > 0.5 || Math.abs(report.available.height - target.env.height) > 0.5) {
      throw Error('Mismatched measurement target')
    }
    if (report.status !== 'ok' && issues.length < 100) {
      issues.push({
        path: request.path, code: report.status,
        message: `${label(target)}: needs ${Math.ceil(report.required.width)}×${Math.ceil(report.required.height)} px, has ${Math.floor(report.available.width)}×${Math.floor(report.available.height)}. Choose a larger footprint or a compact alternative.`.slice(0, 256),
      })
    }
  }
  const resources = Object.fromEntries(Object.entries(request.resources).map(([alias, resource]) =>
    [alias, { id: resource.id, capability: resource.capability, actions: resource.actions, availability: resource.availability, report: digest(resource.report) }]))
  const described = targets.map(({ orientation, footprint, variant, geometry }) => ({ orientation, footprint, variant, ...geometry }))
  const complications = Object.fromEntries(Object.entries(request.complications ?? {}).map(([slot, item]) => [slot, `${item.key}@${item.release}`]))
  const inputs = { package: request.digest, settings: request.settings, resources, registryDigest, profile, targets: described,
    ...(Object.keys(complications).length ? { complications } : {}), ...(request.cover ? { cover: request.cover } : {}) }
  return {
    instanceId: request.instanceId, issues,
    evidence: {
      inputDigest: digest({ inputs, rendererDigest: worker.rendererDigest, browser: worker.browser }),
      rendererDigest: worker.rendererDigest, browser: worker.browser, measuredAt: new Date(profile.now).toISOString(),
      profile, targets: described, reports,
      // Not part of the input digest: render timing varies run to run.
      graphics: [...new Set(request.placements.map(placement => placement.footprint))].map(footprint => ({
        footprint, ...declaredGraphics(request.manifest, footprint, registry),
      })),
      rendered: rendered.map(({ renderMs }) => renderMs),
    },
  }
}

type Bundle = { js: string; css: string; rendererDigest: string }
const bundleDirectory = new URL('../../../../v3-measurement/', import.meta.url)

/** The built worker from the server image, or a fresh build from source where Vite is installed (development and tests). */
async function loadBundle(): Promise<Bundle> {
  try {
    const [js, css] = await Promise.all(['measure.js', 'measure.css'].map(name => readFile(new URL('dist/' + name, bundleDirectory), 'utf8')))
    return { js: js!, css: css!, rendererDigest: createHash('sha256').update(JSON.stringify({ css, js })).digest('hex') }
  } catch {
    const builder = new URL('build.mjs', bundleDirectory).href
    const { buildMeasurementBundle } = await import(builder) as { buildMeasurementBundle: () => Promise<Bundle> }
    return buildMeasurementBundle()
  }
}

type Browser = { version(): string; close(): Promise<void>; newPage(options: object): Promise<Page> }
type Page = {
  route(pattern: string, handler: (route: { abort(): Promise<void> }) => unknown): Promise<void>
  addStyleTag(options: { content: string }): Promise<unknown>
  addScriptTag(options: { content: string }): Promise<unknown>
  evaluate<T>(fn: (input: never) => T | Promise<T>, input: unknown): Promise<T>
}

/** Alpine's Chromium in the server image, where installed. */
function systemChromium() {
  return ['/usr/bin/chromium-browser', '/usr/bin/chromium'].find(path => existsSync(path))
}

/**
 * Starts a measurement worker: a fresh headless Chromium with service workers and every network request blocked,
 * loaded with the trusted renderer bundle. `executablePath` names a Chromium (HAKU_V3_BROWSER); without it the
 * system Chromium the server image installs, else Playwright's own browser.
 */
export async function startV3Worker(executablePath = systemChromium()): Promise<V3Worker> {
  const bundle = await loadBundle()
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ executablePath, headless: true }) as unknown as Browser
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 1 })
    await page.route('**/*', route => route.abort())
    await page.addStyleTag({ content: bundle.css })
    await page.addScriptTag({ content: bundle.js })
    return {
      rendererDigest: bundle.rendererDigest, browser: 'Chromium ' + browser.version(),
      render: (props, targets) => page.evaluate(
        (input: never) => (window as unknown as { measureTargets(input: unknown): Promise<never> }).measureTargets(input),
        { props, targets }),
      close: () => browser.close(),
    }
  } catch (error) {
    await browser.close()
    throw error
  }
}

const measurementTimeoutMs = 60_000

/** Measures placed v3 widgets in one worker, started for this publication and closed after it. */
export function createV3Measure(start: () => Promise<V3Worker>): V3Measure {
  return async (requests, profile, registry) => {
    const registryDigest = digest(registry)
    const worker = await start()
    let timer: NodeJS.Timeout | undefined
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('Measurement timed out')), measurementTimeoutMs) })
    try {
      const results: V3MeasureResult[] = []
      for (const request of requests) {
        const targets = v3Targets(request, profile)
        const reports: LayoutReport[] = []
        const rendered: Rendered[] = []
        // The renderer takes one footprint at a time; each orientation's tiles of that footprint render together.
        for (const footprint of [...new Set(targets.map(target => target.footprint))]) {
          const group = targets.filter(target => target.footprint === footprint)
          const complications = footprint === 'page' ? Object.fromEntries(Object.entries(request.complications ?? {})
            .map(([slot, manifest]) => [slot, worstCaseComplication(manifest, registry)])) : undefined
          // The longest a cover's event and countdown can read: the resource's name and the page it returns to.
          const cover = footprint === 'page' && request.cover ? {
            event: { kind: request.cover.kind, title: 'W'.repeat(80), at: '2026-01-01T00:00:00.000Z', source: 'W'.repeat(120) },
            endsAt: Date.now() + 600_000, returnTo: request.cover.returnTo,
          } : undefined
          const props = { manifest: request.manifest, footprint, settings: request.settings, resources: request.resources, registry, ...(complications ? { complications } : {}), ...(cover ? { cover } : {}) }
          const result = await Promise.race([worker.render(props, group.map(({ variant, env }) => ({ variant, env }))), deadline])
          if (result.reports.length !== group.length) throw Error('Incomplete measurements')
          // Reports come back in target order; put them back where each target sits in the full list.
          for (const [index, target] of group.entries()) reports[targets.indexOf(target)] = result.reports[index]!
          rendered.push({ scenes: result.scenes, renderMs: result.renderMs })
        }
        results.push(evaluateV3Evidence(request, profile, registryDigest, targets, reports, worker, rendered, registry))
      }
      return results
    } finally {
      clearTimeout(timer)
      await worker.close()
    }
  }
}
