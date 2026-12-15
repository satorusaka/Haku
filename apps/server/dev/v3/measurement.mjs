import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { buildMeasurementBundle as buildBundle } from '../../v3-measurement/build.mjs'
import { canonicalJson, v3PageShapes, v3PageZoom, v3ReferencePage, worstCaseComplication } from '@haku/contracts/v3'
import { declaredGraphics as declaredFor } from '../../src/v1/modules/widgets/v3-measurement.ts'
import { clock, zone, registry } from './fixtures.mjs'

const digest = value => createHash('sha256').update(canonicalJson(value)).digest('hex')

// Library mode embeds the exact renderer styles and curated font files as data URLs.
export function buildMeasurementBundle() {
  return buildBundle(fileURLToPath(new URL('measurement-entry.jsx', import.meta.url)))
}

// The lab's reference display for page layouts (doc 29): its safe area in CSS pixels, landscape.
export const referenceDisplay = v3ReferencePage

export function targetsFor(revision) {
  const page = revision.footprint === 'page'
  const [columns, rows] = page ? [0, 0] : revision.footprint.split('x').map(Number)
  const { locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion } = revision.environment
  const targets = []
  const add = (variant, size) => targets.push({ variant, env: {
    ...size, timeZone: zone, now: Date.parse(clock), locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion,
  } })
  for (const zoom of [75, 100]) {
    const pitch = 80 * zoom / 100
    for (const orientation of ['portrait', 'landscape']) {
      // A page lays out at each display shape's real size with type and spacing scaled to it (v3PageZoom): the
      // reference at both household zooms, 16:9 and 4:3 at 100%.
      const shapes = page ? (zoom === 100 ? v3PageShapes : [v3ReferencePage]) : [undefined]
      for (const shape of shapes) {
        const [width, height] = !shape ? [columns * pitch - 8, rows * pitch - 8]
          : orientation === 'landscape' ? [shape.width, shape.height] : [shape.height, shape.width]
        const scale = shape ? v3PageZoom(width, height, zoom) : zoom
        for (const variant of ['interactive', 'ambient']) add(variant, { pitch, width, height, orientation, zoom: scale })
      }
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
        hint: env.orientation + (revision.footprint === 'page' ? ' ' + env.width + '×' + env.height : '') + ' ' + env.zoom + '% ' + variant + ' · choose a larger footprint or a compact alternative.',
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
    // Doc 29: every filled slot is measured with its complication's worst-case text, so a real value never overflows.
    const complications = Object.fromEntries(Object.entries(revision.complications ?? {}).map(([slot, item]) =>
      [slot, worstCaseComplication(item.manifest, registry)]))
    const { reports, scenes, renderMs } = await page.evaluate(input => window.measureTargets(input), {
      props: { manifest, footprint, settings, resources, registry, complications }, targets,
    })
    return evaluateEvidence(revision, targets, reports, rendererDigest, browser.version(), { scenes, renderMs })
  } finally {
    if (testBrowser) await page?.close()
    else await browser.close()
  }
}
