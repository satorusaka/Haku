import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fontStyle, fontVariations, typeAttributes } from '../src/widgets/typography.ts'

// HAK-255 step 6c: curated variable families, axes by name or number, host-owned optical size, numerals by role.
test('weight and width become font-weight and font-stretch; author numerals win over the host default', () => {
  assert.deepEqual(fontStyle({ weight: 'semibold', width: 'condensed' }), { fontWeight: 600, fontStretch: '75%' })
  assert.deepEqual(fontStyle({ weight: 720, width: 151 }), { fontWeight: 720, fontStretch: '151%' })
  assert.deepEqual(fontStyle(), {})
  const bound = typeAttributes({ family: 'rounded', size: 18 }, 'tabular')
  assert.equal(bound['data-family'], 'rounded')
  assert.equal(bound['data-numerals'], 'tabular')
  assert.deepEqual(bound.style, { '--hw-type-size': 18 })
  assert.equal(typeAttributes({ numerals: 'proportional' }, 'tabular')['data-numerals'], 'proportional')
  assert.equal(typeAttributes(undefined, 'proportional').style, undefined)
  assert.equal(typeAttributes({ weight: 'bold' })['data-weight'], 'bold')
  assert.equal(typeAttributes({ trim: 'cap' })['data-trim'], 'cap')
  assert.equal(typeAttributes({})['data-trim'], undefined)
})

test('scene text takes optical size from its drawn size, clamped to the family, and rounded adds roundness', () => {
  assert.equal(fontVariations('sans', 72), "'opsz' 72")
  assert.equal(fontVariations(undefined, 300), "'opsz' 144")
  assert.equal(fontVariations('serif', 4), "'opsz' 9")
  assert.equal(fontVariations('rounded', 12.34), "'opsz' 12.3, 'ROND' 100")
  // Google Sans Code has no optical size axis; before measurement nothing is set.
  assert.equal(fontVariations('mono', 40), undefined)
  assert.equal(fontVariations('sans', undefined), undefined)
  assert.equal(fontVariations('rounded', undefined), "'ROND' 100")
  // An author's roundness wins over the family default, by number or by name (HAK-285).
  assert.equal(fontVariations('rounded', 72, 40), "'opsz' 72, 'ROND' 40")
  assert.equal(fontVariations('sans', undefined, 'soft'), "'ROND' 50")
  assert.equal(fontVariations(undefined, undefined, 0), "'ROND' 0")
})

test('HTML text sets roundness inline and leaves optical size to the browser', () => {
  assert.deepEqual(fontStyle({ roundness: 40 }), { fontVariationSettings: "'ROND' 40" })
  assert.deepEqual(fontStyle({ family: 'rounded', roundness: 'none', weight: 650 }), { fontWeight: 650, fontVariationSettings: "'ROND' 0" })
  assert.deepEqual(typeAttributes({ family: 'rounded', roundness: 'full' }).style, { fontVariationSettings: "'ROND' 100" })
})

test('the stylesheet loads only the three runtime families and keeps figures lining', () => {
  const css = readFileSync(new URL('../src/widgets/style.css', import.meta.url), 'utf8')
  const imports = [...css.matchAll(/@import "(@fontsource[^"]+)"/g)].map(m => m[1])
  assert.deepEqual(imports, ['@fontsource-variable/google-sans-flex/full.css', '@fontsource-variable/fraunces/full.css', '@fontsource-variable/fraunces/full-italic.css',
    '@fontsource-variable/google-sans-code/full.css', '@fontsource-variable/google-sans-code/full-italic.css'])
  assert.match(css, /\[data-family="rounded"\]\s*\{[^}]*'ROND' 100/)
  assert.match(css, /\[data-numerals="tabular"\]\s*\{[^}]*lining-nums tabular-nums/)
  assert.match(css, /\[data-numerals="proportional"\]\s*\{[^}]*lining-nums proportional-nums/)
  // No rule names an older face, and fonts snap between axis values: no rule transitions a font property.
  for (const file of ['style.css', 'composition.css', 'calendar-views.css']) {
    const sheet = readFileSync(new URL('../src/widgets/' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(sheet, /['"](Geist|Archivo)/)
    assert.doesNotMatch(sheet, /transition(-property)?\s*:[^;{}]*\b(font|all)\b/)
  }
})

test('cap trim uses text-box with a measured fallback, and digits roll in a window just past the cap box', () => {
  const css = readFileSync(new URL('../src/widgets/style.css', import.meta.url), 'utf8')
  assert.match(css, /\[data-trim="cap"\]\s*\{\s*text-box: trim-both cap alphabetic;/)
  assert.match(css, /@supports not \(text-box: trim-both cap alphabetic\)/)
  // Ink past the cap box (round tops, overshoot) gets clip room that takes no layout space.
  assert.match(css, /\[data-trim="cap"\] \{ padding-block: \.12em \.25em; margin-block: -\.12em -\.25em; \}/)
  // The roll window is padding with a matching negative margin, so layout stays trimmed while the clip reaches past it.
  assert.match(css, /\[data-trim="cap"\] \.hw-roll \{ padding-block: \.06em; margin-block: -\.06em; \}/)
  assert.match(css, /\[data-trim="cap"\] \.hw-roll-out \{ inset: \.06em auto auto 0; \}/)
})

test('tracking steps, italic and case forms (HAK-289)', () => {
  const css = readFileSync(new URL('../src/widgets/style.css', import.meta.url), 'utf8')
  for (const [step, spacing] of [['tight', '-.02em'], ['wide', '.04em'], ['wider', '.12em']])
    assert.match(css, new RegExp(`\\[data-tracking="${step}"\\]\\s*\\{\\s*letter-spacing: ${spacing.replace('.', '\\.')};`))
  assert.match(css, /\[data-case-forms="true"\]\s*\{\s*font-feature-settings: 'case';/)
  assert.deepEqual(fontStyle({ italic: true }), { fontStyle: 'italic' })
  assert.deepEqual(fontStyle({ italic: false, roundness: 40 }), { fontVariationSettings: "'ROND' 40", fontStyle: 'normal' })
  assert.equal(typeAttributes({ caseForms: true })['data-case-forms'], true)
  assert.equal(typeAttributes({ italic: true })['data-italic'], true)
  assert.match(css, /\.hw-text\[data-italic="true"\] \{ padding-inline-end: \.2em; margin-inline-end: -\.2em; \}/)
  assert.equal(typeAttributes({ tracking: 'wider' })['data-tracking'], 'wider')
})

test('widget text keeps room for its tails whatever order the stylesheets load in (HAK-831)', () => {
  const css = readFileSync(new URL('../src/widgets/composition.css', import.meta.url), 'utf8')
  // Two classes beat the reset `.hw *` in style.css; inside :where() alone the rule tied with it and the later file won.
  assert.match(css, /^\.hw \.hw-text:where\(:not\(\[data-trim\]\)\)[^{]*\{ padding-block:var\(--hw-ink-room,\.15em\); margin-block:calc\(-1 \* var\(--hw-ink-room,\.15em\)\); \}/m)
  assert.match(css, /^\.hw \.hw-text\[data-lines\]:not\(\[data-lines="1"\]\) \{ --hw-ink-room:\.12em; \}/m)
})
