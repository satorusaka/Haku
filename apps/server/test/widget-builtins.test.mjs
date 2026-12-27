import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBuiltins, builtinsFile, checkBuiltinsFit } from '../../../dev/widgets/build-builtins.mjs'
import { readFileSync } from 'node:fs'

test('the seeded built-ins match their SDK sources (run node dev/widgets/build-builtins.mjs after changing one)', async () => {
  assert.equal(readFileSync(builtinsFile, 'utf8'), await buildBuiltins())
})

// Fit is checked when the built-ins are built, never when a household publishes. Outside CI a machine without a
// Chromium skips it; in CI it must run. Range layouts check each range at its corners, so a run takes a few minutes.
test('every built-in fits every size it offers, apart from the known findings in dev/widgets/fit-baseline.json', { timeout: 600_000 }, async t => {
  let result
  try { result = await checkBuiltinsFit() } catch (error) {
    if (!process.env.CI && /Executable doesn't exist|chrome|browser/i.test(String(error?.message))) return t.skip('No Chromium to check fit with.')
    throw error
  }
  assert.deepEqual(result.fresh.map(result.describe), [], 'New fit findings: fix the layouts, or run node dev/widgets/build-builtins.mjs --accept-fit after looking at them.')
})

// Scene text centres its em box, but Google Sans Flex digits sit .025 em above that middle and reach about .375 em
// either way with their overshoot, so big digits centred in a snug scene lost the tops of 0, 2, 3 and 8 (HAK-770).
test('big digits in a scene keep their round tops and bottoms inside it', () => {
  const cut = []
  let checked = 0
  const visit = (node, key) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'scene' && Array.isArray(node.size)) for (const mark of node.marks) {
      const y = mark.at?.[1], { size } = mark
      if (mark.type !== 'text' || typeof mark.text === 'string' || (mark.family ?? 'sans') !== 'sans' || typeof y !== 'number' || typeof size !== 'number') continue
      checked++
      const middle = y - size * 0.025, reach = size * 0.375
      if (middle - reach < -0.01 || middle + reach > node.size[1] + 0.01) cut.push(`${key}: ${size} at ${y} in ${node.size}`)
    }
    for (const child of Object.values(node)) visit(child, key)
  }
  for (const widget of JSON.parse(readFileSync(builtinsFile, 'utf8'))) visit(widget.layouts, widget.key)
  assert.ok(checked > 0)
  assert.deepEqual([...new Set(cut)], [])
})

// A page's size class is picked after zoom, so type that differs by class makes a step up in zoom draw smaller (HAK-729).
test('the built-in pages use the same type sizes in every size class', () => {
  const typeSizes = node => {
    const sizes = new Map()
    const walk = value => {
      if (!value || typeof value !== 'object') return
      const { type, typography, size, height } = value
      const drawn = typography?.size ?? (type === 'icon' || type === 'text' ? size ?? height : undefined)
      if (drawn !== undefined) {
        const content = JSON.stringify([type, value.text ?? value.value ?? value.icon ?? value.name ?? value.content])
        sizes.set(content, (sizes.get(content) ?? new Set()).add(drawn))
      }
      Object.values(value).forEach(walk)
    }
    walk(node)
    return sizes
  }
  let compared = 0
  for (const manifest of JSON.parse(readFileSync(builtinsFile, 'utf8'))) for (const orientation of ['landscape', 'portrait']) {
    const [first, ...rest] = (manifest.layouts ?? []).filter(layout => layout.footprint === 'page' && (layout.orientation ?? orientation) === orientation)
    for (const layout of rest) {
      const sizes = typeSizes(first.root), others = typeSizes(layout.root)
      for (const [content, drawn] of others) if (sizes.has(content)) {
        compared++
        assert.deepEqual([...drawn].sort(), [...sizes.get(content)].sort(), `${manifest.key} ${layout.size} ${orientation}: ${content}`)
      }
    }
  }
  assert.ok(compared > 20, 'pages with more than one size class were compared')
})
