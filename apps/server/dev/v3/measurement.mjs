import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { buildMeasurementBundle as buildBundle } from '../../v3-measurement/build.mjs'
import { canonicalJson, v3LayoutFor, v3PageShapes, v3PageSizes, worstCaseComplication } from '@haku/contracts/v3'
import { declaredGraphics as declaredFor } from '../../src/v1/modules/widgets/v3-measurement.ts'
import { clock, zone, registry } from './fixtures.mjs'

/** The smallest scene text a page may draw, in CSS px at 100% (doc 32). */
export const sceneTextFloor = 12

const digest = value => createHash('sha256').update(canonicalJson(value)).digest('hex')

// Library mode embeds the exact renderer styles and curated font files as data URLs.
export function buildMeasurementBundle() {
  return buildBundle(fileURLToPath(new URL('measurement-entry.jsx', import.meta.url)))
}

export function targetsFor(revision) {
  const page = revision.footprint === 'page'
  const [columns, rows] = page ? [0, 0] : revision.footprint.split('x').map(Number)
  const { locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion } = revision.environment
  const targets = []
  const add = (variant, size) => targets.push({ variant, env: {
    ...size, timeZone: zone, now: Date.parse(clock), locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion,
  } })
  if (page) {
    // Doc 32: a page renders at real size, so zoom only moves a display between size classes. Each class is measured at
    // its smallest shapes, in layout units at 100%, where its layout has the least room. A class that shows the same
    // layout as the class below it has more room than that one, so it is skipped.
    for (const orientation of ['portrait', 'landscape']) {
      let below
      for (const size of v3PageSizes) {
        const layout = v3LayoutFor(revision.manifest.layouts, 'page', orientation, size)
        if (!layout || layout === below) continue
        below = layout
        for (const shape of v3PageShapes[size]) {
          const [width, height] = orientation === 'landscape' ? [shape.width, shape.height] : [shape.height, shape.width]
          for (const variant of ['interactive', 'ambient']) add(variant, { pitch: 80, width, height, orientation, zoom: 100, pageSize: size })
        }
      }
    }
    return targets
  }
  for (const zoom of [75, 100]) {
    const pitch = 80 * zoom / 100
    for (const orientation of ['portrait', 'landscape']) {
      const [width, height] = [columns * pitch - 8, rows * pitch - 8]
      for (const variant of ['interactive', 'ambient']) add(variant, { pitch, width, height, orientation, zoom })
    }
  }
  return targets
}

/** Declared cost of every scene the placed footprint can show, per scene and summed (HAK-225). */
export const declaredGraphics = revision => declaredFor(revision.manifest, revision.footprint, registry)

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
        hint: revision.footprint === 'page'
          ? env.pageSize + ' ' + env.orientation + ' ' + env.width + '×' + env.height + ' ' + variant + ' · drop detail from the ' + env.pageSize + ' layout, or add a layout for this class.'
          : env.orientation + ' ' + env.zoom + '% ' + variant + ' · choose a larger footprint or a compact alternative.',
      })
    }
  }
  // Doc 32: scene text on a page must stay readable at the smallest shape of each size class.
  for (const [index, smallest] of (rendered?.sceneText ?? []).entries()) {
    const { variant, env } = targets[index]
    if (revision.footprint !== 'page' || !smallest || smallest.px >= sceneTextFloor) continue
    issues.push({
      phase: 'presentation', severity: 'error', code: 'SCENE_TEXT_SMALL', path: smallest.path, footprint: 'page',
      expected: sceneTextFloor + ' px', actual: smallest.px + ' px',
      hint: env.pageSize + ' ' + env.orientation + ' ' + env.width + '×' + env.height + ' ' + variant + ' · give the scene more room in the ' + env.pageSize + ' layout, or use text instead.',
    })
  }
  const { manifest, ...inputs } = revision
  return {
    issues,
    evidence: {
      inputDigest: digest({ inputs, targets, rendererDigest, browser }),
      rendererDigest, browser, targets, reports,
      // Not part of the input digest: render timing varies run to run. Element counts come from each target's SVG.
      graphics: { ...declaredGraphics(revision), rendered: rendered ? { scenes: rendered.scenes, renderMs: rendered.renderMs } : null },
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
    // Doc 29: every filled slot is measured with its complication's worst-case text, so a real value never overflows.
    const complications = Object.fromEntries(Object.entries(revision.complications ?? {}).map(([slot, item]) =>
      [slot, worstCaseComplication(item.manifest, registry)]))
    const { reports, scenes, sceneText, renderMs } = await page.evaluate(input => window.measureTargets(input), {
      props: { manifest, footprint, settings, resources, registry, complications }, targets,
    })
    return evaluateEvidence(revision, targets, reports, rendererDigest, browser.version(), { scenes, renderMs, sceneText })
  } finally {
    if (testBrowser) await page?.close()
    else await browser.close()
  }
}
