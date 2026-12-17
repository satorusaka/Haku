import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { defaultDisplayStyle, hexToOklch, litColors, referenceCellPitch, rampColor, squircleCornerBoost, styleVariables, tintColor } from '../src/display/style.ts'

test('sizes scale with the cell pitch, so a widget looks the same at every zoom (ADR-028)', () => {
  const base = styleVariables(defaultDisplayStyle)
  const doubled = styleVariables({ ...defaultDisplayStyle, cellPitch: referenceCellPitch * 2 })
  assert.equal(base['--hd2-type-display'], '40px')
  assert.equal(doubled['--hd2-type-display'], '80px')
  assert.equal(doubled['--hd2-radius'], '32px')
  assert.equal(base['--hd2-space'], '4px')
  // The touch target is the 1u cell (ADR-032 guideline) and never goes below 44 px.
  assert.equal(base['--hd2-touch'], base['--hd2-cell'])
  assert.equal(styleVariables({ ...defaultDisplayStyle, cellPitch: 40 })['--hd2-touch'], '44px')
})

test('squircle corners keep the grid scale and the Corners setting, boosted only where corner-shape is drawn (ADR-032)', () => {
  const corners = style => styleVariables({ ...defaultDisplayStyle, ...style })
  assert.equal(corners({})['--hd2-corner'], 'calc(16px * var(--hd2-corner-boost, 1))')
  assert.equal(corners({})['--hd2-corner-inner'], 'calc(10px * var(--hd2-corner-boost, 1))')
  assert.equal(corners({ cornerScale: 1.5 })['--hd2-corner'], 'calc(24px * var(--hd2-corner-boost, 1))')
  assert.equal(corners({ cornerScale: 0.5, cellPitch: referenceCellPitch * 2 })['--hd2-corner'], 'calc(16px * var(--hd2-corner-boost, 1))')
  // The concentric floor scales the same way, so concentric content keeps its proportions.
  assert.equal(corners({})['--hd2-corner-min'], 'calc(4px * var(--hd2-corner-boost, 1))')
  assert.equal(corners({ cornerScale: 1.5, cellPitch: referenceCellPitch * 2 })['--hd2-corner-min'], 'calc(12px * var(--hd2-corner-boost, 1))')
  // style.css sets the same boost under @supports (corner-shape: squircle), and 1 everywhere else.
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  assert.match(css, /:root, \[data-haku-display-theme\] \{ --hd2-corner-boost: 1; \}/)
  const supported = css.match(/@supports \(corner-shape: squircle\) \{\s*:root, \[data-haku-display-theme\] \{ --hd2-corner-boost: ([\d.]+); \}/)
  assert.equal(Number(supported?.[1]), squircleCornerBoost)
})

test('appearance, surface and Low power set the chassis (ADR-027, ADR-030)', () => {
  assert.equal(styleVariables(defaultDisplayStyle)['--hd2-chassis'], '#1a1b1e')
  assert.equal(styleVariables({ ...defaultDisplayStyle, appearance: 'light' })['--hd2-chassis'], '#f4f4f2')
  const glass = styleVariables({ ...defaultDisplayStyle, surface: 'glass' })
  assert.match(glass['--hd2-blur'], /^blur\(20px\)/)
  const lowPower = styleVariables({ ...defaultDisplayStyle, surface: 'glass', lowPower: true })
  assert.equal(lowPower['--hd2-blur'], 'none')
  assert.equal(lowPower['--hd2-chassis'], '#141518e0')
  assert.equal(lowPower['--hd2-motion'], '120ms')
})

test('Tinted keeps an author colour lightness and takes the key hue', () => {
  const key = '#54d8f4'
  const tinted = tintColor('#e0457b', key)
  const [, l, , h] = tinted.match(/oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)/).map(Number)
  assert.ok(Math.abs(l - hexToOklch('#e0457b').l * 100) < 0.2)
  assert.ok(Math.abs(h - hexToOklch(key).h) < 0.2)
  assert.equal(rampColor('red', 0, 5), 'var(--hd2-fill-strong)')
  assert.equal(rampColor('red', 4, 5), 'color-mix(in oklch, red 100%, var(--hd2-fill-strong))')
})

// ADR-032: lit text and icon must read on the lit tint for every key, in both appearances and at night.
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

test('lit text and icons pass 4.5:1 on the lit tint for every key, day and night', () => {
  const keys = ['#54d8f4', '#f5b84a', '#8f7cf7', '#7bd88f', '#ff6b8a', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#888888', '#ffffff', '#000000']
  for (const key of keys) for (const appearance of ['dark', 'light']) for (const night of [false, true]) {
    const lit = litColors(key, appearance, night)
    for (const background of [lit.top, lit.bottom]) {
      assert.ok(contrast(lit.text, background) >= 4.5, `${key} ${appearance} night=${night} text ${contrast(lit.text, background).toFixed(2)}`)
      assert.ok(contrast(lit.icon, background) >= 4.5, `${key} ${appearance} night=${night} icon ${contrast(lit.icon, background).toFixed(2)}`)
    }
  }
})

test('night dimming and Low power turn the glows off', () => {
  const day = styleVariables(defaultDisplayStyle)
  assert.match(day['--hd2-lit-shadow'], /22px/)
  for (const style of [{ ...defaultDisplayStyle, night: true }, { ...defaultDisplayStyle, lowPower: true }]) {
    const vars = styleVariables(style)
    assert.equal(vars['--hd2-level-glow'], 'none')
    assert.doesNotMatch(vars['--hd2-lit-shadow'], /22px/)
  }
  assert.ok(hexToOklch(styleVariables({ ...defaultDisplayStyle, night: true })['--hd2-lit-bottom']).l < 0.45)
})

test('author backgrounds clamp to mid brightness so white text passes 4.5:1 (ADR-032)', async () => {
  const { clampBackground } = await import('../src/display/style.ts')
  for (const color of ['#ffffff', '#000000', '#ffd400', '#3f78b0', '#4b3f8c', '#ff00ff', '#00ff88', '#59647a']) {
    const clamped = clampBackground(color)
    const { l, c } = hexToOklch(clamped)
    assert.ok(l >= 0.395 && l <= 0.565 && c <= 0.135, `${color} → ${clamped}`)
    assert.ok(contrast('#ffffff', clamped) >= 4.5, `${color} → ${clamped} ${contrast('#ffffff', clamped).toFixed(2)}`)
  }
  // Colours already in range keep their value.
  for (const board of ['#3f4b58', '#4a493c', '#59647a', '#3f78b0', '#4b3f8c']) assert.equal(clampBackground(board), board)
})

const repeatScope = (settings, inputs = {}) => ({ inputs, settings, now: new Date('2026-11-29T12:00:00Z') })

test('the selected mode disc is #18191c on Solid Dark and follows the chip-off family elsewhere', () => {
  const disc = (appearance, surface) => styleVariables({ ...defaultDisplayStyle, appearance, surface })['--hd2-chip-selected']
  assert.equal(disc('dark', 'solid'), '#18191c')
  // Light themes use the chip-off ink (#101214) at a stronger alpha than chipOff's 6%.
  assert.match(disc('light', 'solid'), /^#101214[0-9a-f]{2}$/)
  assert.ok(parseInt(disc('light', 'solid').slice(7), 16) > parseInt(styleVariables({ ...defaultDisplayStyle, appearance: 'light' })['--hd2-chip-off'].slice(7), 16))
  assert.ok(disc('dark', 'glass') && disc('light', 'glass'))
})

test('a light\'s warmth maps to amber at the warm end, near white in the middle and blue at the cool end', async () => {
  const { warmthColor, warmthGradient, litVariables, hexToOklch } = await import('../src/display/style.ts')
  const hue = kelvin => hexToOklch(warmthColor(kelvin))
  assert.ok(hue(2700).h > 50 && hue(2700).h < 90 && hue(2700).c > 0.1, 'amber at 2700 K')
  assert.ok(hue(4500).c < 0.03, 'near neutral at 4500 K')
  assert.ok(hue(6500).h > 220 && hue(6500).h < 270, 'blue at 6500 K')
  assert.equal(warmthColor(1000), warmthColor(2000), 'clamped at the warm end')
  assert.equal(warmthColor(9000), warmthColor(6500), 'clamped at the cool end')
  assert.match(warmthGradient(2200, 6500), /^linear-gradient\(to right, #[0-9a-f]{6} 0%, .* 100%\)$/)
  const vars = litVariables(warmthColor(2700), { appearance: 'dark', surface: 'solid', lowPower: false })
  assert.ok(vars['--hd2-lit-top'] && vars['--hd2-level-edge'] && vars['--hd2-lit-shadow'])
})

test('series colours are six distinct accents for each appearance', () => {
  for (const appearance of ['dark', 'light']) {
    const vars = styleVariables({ ...defaultDisplayStyle, appearance })
    const colours = [0, 1, 2, 3, 4, 5].map(index => vars[`--hd2-series-${index}`])
    assert.equal(new Set(colours).size, 6)
    assert.ok(colours.every(colour => /^#[0-9a-f]{6}$/.test(colour)))
  }
})
