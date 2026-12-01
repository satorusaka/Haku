import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultDisplayStyle, hexToOklch, referenceCellPitch, rampColor, styleVariables, tintColor } from '../src/v2/style.ts'
import { display, evaluate } from '../src/v2/expressions.ts'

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

test('expressions read inputs, settings and repeat items, and unavailable inputs read as null', () => {
  const scope = {
    inputs: { light: { availability: 'ready', value: { isOn: true, level: 64 } }, gone: { availability: 'unavailable', value: null } },
    settings: { label: 'Lamp' }, item: { count: 7 }, index: 3, now: new Date('2026-11-29T12:00:00Z'), locale: 'en-GB',
  }
  assert.equal(evaluate({ bind: 'light.level' }, scope), 64)
  assert.equal(evaluate({ bind: 'gone.level' }, scope), null)
  assert.equal(evaluate({ bind: 'setting.label' }, scope), 'Lamp')
  assert.equal(evaluate({ bind: 'item.count' }, scope), 7)
  assert.equal(evaluate({ op: 'format', value: { bind: 'light.level' }, style: 'percent' }, scope), '64%')
  assert.equal(evaluate({ op: 'scale', value: { bind: 'item.count' }, domain: [0, 10], steps: 5 }, scope), 3)
  assert.equal(evaluate({ op: 'scale', value: 10, domain: [0, 10], steps: 5 }, scope), 4)
  assert.equal(evaluate({ op: 'default', args: [{ bind: 'gone.level' }, 'Off'] }, scope), 'Off')
  assert.equal(evaluate({ op: 'compare', cmp: 'gt', args: [{ bind: 'light.level' }, 50] }, scope), true)
  assert.equal(evaluate({ op: 'and', args: [{ bind: 'light.isOn' }, { op: 'not', arg: { bind: 'gone.level' } }] }, scope), true)
  assert.equal(evaluate({ op: 'clamp', value: 140, min: 0, max: 100 }, scope), 100)
  assert.equal(evaluate({ op: 'format', value: 3725, style: 'duration' }, scope), '1:02:05')
  assert.equal(evaluate({ op: 'format', value: '2026-11-29T14:00:00Z', style: 'relative' }, scope), 'in 2 hours')
  assert.equal(display(null), '—')
  assert.equal(display(true), 'On')
})

test('every name in the Haku icon set has icon data', async () => {
  const { v2IconNames } = await import('@haku/contracts')
  const { namedIcons } = await import('../src/v2/icons.ts')
  for (const name of v2IconNames) assert.ok(Array.isArray(namedIcons[name]) && namedIcons[name].length > 0, name)
  assert.equal(Object.keys(namedIcons).length, v2IconNames.length)
})
