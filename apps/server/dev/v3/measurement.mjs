import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { canonicalJson, chartsIn, historyCapabilityKind, measureChartCost, measureSceneCost, scenesIn } from '@haku/contracts/v3'
import { clock, zone, registry } from './fixtures.mjs'

const digest = value => createHash('sha256').update(canonicalJson(value)).digest('hex')

// Library mode embeds the exact renderer styles and curated font files as data URLs.
export async function buildMeasurementBundle() {
  const { build } = await import('vite')
  const bundle = await build({
    configFile: false, envFile: false, logLevel: 'error',
    root: fileURLToPath(new URL('../../../../', import.meta.url)),
    // The smoke harness also hosts Vite dev clients in this process.
    oxc: { jsx: { development:false } },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false, lib: { entry: fileURLToPath(new URL('measurement-entry.jsx', import.meta.url)), formats: ['iife'], name: 'HakuMeasure' },
    },
  })
  const entries = [bundle].flat().flatMap(result => result.output)
  const css = entries.find(item => item.fileName.endsWith('.css'))?.source
  const js = entries.find(item => item.type === 'chunk')?.code
  if (!js || !css || !css.includes('data:font/')) throw Error('Missing measurement bundle or font data')
  return { css, js, rendererDigest: digest({ css, js }) }
}

export function targetsFor(revision) {
  const [columns, rows] = revision.footprint.split('x').map(Number)
  const { locale, theme, tinted, keyColor, font, hourCycle, lowPower, reducedMotion } = revision.environment
  const targets = []
  for (const zoom of [75, 100]) {
    const pitch = 80 * zoom / 100
    for (const orientation of ['portrait', 'landscape']) {
      for (const variant of ['interactive', 'ambient']) {
        targets.push({ variant, env: {
          pitch, width: columns * pitch - 8, height: rows * pitch - 8, orientation, zoom,
          timeZone: zone, now: Date.parse(clock), locale, theme, tinted, keyColor, font, hourCycle, lowPower, reducedMotion,
        } })
      }
    }
  }
  return targets
}

/** Declared cost of every scene the placed footprint can show, per scene and summed (HAK-225). */
export function declaredGraphics(revision) {
  const index = revision.manifest?.layouts?.findIndex(layout => layout.footprint === revision.footprint) ?? -1
  const layout = revision.manifest?.layouts?.[index]
  if (!layout) return { scenes: [], total: null }
  const branches = ['root', 'ambient', 'interactive'].filter(key => layout[key])
  const scenes = branches.flatMap(key => scenesIn(layout[key], '/layouts/' + index + '/' + key))
    .map(({ path, scene }) => ({ path, cost: measureSceneCost(scene) }))
  // Charts are charged at the items each source may carry: the negotiated history maxItems, else the list's schema bound.
  const itemsOf = ref => {
    const [alias, ...fields] = ref.split('.')
    const input = revision.manifest.inputs[alias]
    if (input?.history) return { items: input.history.maxItems, history: historyCapabilityKind[input.capability] }
    let schema = registry[input?.capability]?.report
    for (const field of fields) schema = schema?.properties?.[field]
    return { items: schema?.maxItems ?? 0 }
  }
  const charts = branches.flatMap(key => chartsIn(layout[key], '/layouts/' + index + '/' + key))
    .map(({ path, chart }) => ({ path, chart: true, cost: measureChartCost(chart, itemsOf) }))
  scenes.push(...charts)
  const total = scenes.reduce((sum, { cost }) => Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, (sum?.[k] ?? 0) + v])), null)
  return { scenes, total }
}

export function evaluateEvidence(revision, targets, reports, rendererDigest, browser, rendered) {
  if (targets.length === 0 || reports.length !== targets.length) throw Error('Incomplete measurements')
  const issues = []
  for (const [index, report] of reports.entries()) {
    if (!report || ![report.required?.width, report.required?.height, report.available?.width, report.available?.height].every(Number.isFinite)) {
      throw Error('Invalid bounds')
    }
    const { variant, env } = targets[index]
    if (report.available.width !== env.width || report.available.height !== env.height) throw Error('Mismatched measurement target')
    if (report.status !== 'ok') {
      issues.push({
        phase: 'presentation', severity: 'error', code: report.status, path: report.path,
        footprint: revision.footprint, expected: report.available, actual: report.required,
        hint: env.orientation + ' ' + env.zoom + '% ' + variant + ' · choose a larger footprint or a compact alternative.',
      })
    }
  }
  const { manifest, ...inputs } = revision
  return {
    issues,
    evidence: {
      inputDigest: digest({ inputs, targets, rendererDigest, browser }),
      rendererDigest, browser, targets, reports,
      // Not part of the input digest: render timing varies run to run. Element counts come from each target's SVG.
      graphics: { ...declaredGraphics(revision), rendered: rendered ?? null },
    },
  }
}

let bundle
export async function measure(revision, testBrowser) {
  const { chromium } = await import('playwright')
  bundle ??= buildMeasurementBundle().catch(error => { bundle = undefined; throw error })
  const { js, css, rendererDigest } = await bundle
  const browser = testBrowser ?? await chromium.launch({ channel: 'chrome' })
  let page
  try {
    page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 1 })
    await page.route('**/*', route => route.abort())
    await page.addStyleTag({ content: css })
    await page.addScriptTag({ content: js })
    const targets = targetsFor(revision)
    const { manifest, footprint, settings, resources } = revision
    const { reports, scenes, renderMs } = await page.evaluate(input => window.measureDevelopmentTargets(input), {
      props: { manifest, footprint, settings, resources, registry }, targets,
    })
    return evaluateEvidence(revision, targets, reports, rendererDigest, browser.version(), { scenes, renderMs })
  } finally {
    if (testBrowser) await page?.close()
    else await browser.close()
  }
}
