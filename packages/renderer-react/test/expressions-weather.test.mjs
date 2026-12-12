import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { evaluate } from '../src/v2/expressions.ts'

// Times on the display's clock: built from local parts, as the display reads them.
const at = hour => new Date(2026, 11, 12, hour).toISOString()
const scope = locale => ({ inputs: {}, settings: {}, now: new Date(2026, 11, 12, 7), locale })
const hourOfDay = (hour, locale, pad) => evaluate({ op: 'format', value: at(hour), style: 'hourOfDay', ...(pad ? { pad } : {}) }, scope(locale))
const number = value => evaluate({ op: 'format', value, style: 'number', digits: 0, unit: '°', pad: 2 }, scope('en-GB'))

test('hourOfDay follows the display locale clock', () => {
  assert.equal(hourOfDay(8, 'en-GB'), '08:00')
  assert.equal(hourOfDay(13, 'en-GB'), '13:00')
  assert.equal(hourOfDay(8, 'en-US'), '8 AM')
  assert.equal(hourOfDay(13, 'en-US'), '1 PM')
  assert.equal(hourOfDay(0, 'en-US'), '12 AM')
})

test('pad: 2 pads one-digit hours and numbers with a figure space', () => {
  assert.equal(hourOfDay(8, 'en-US', 2), ' 8 AM')
  assert.equal(hourOfDay(10, 'en-US', 2), '10 AM')
  assert.equal(hourOfDay(8, 'en-GB', 2), '08:00')
  assert.equal(number(7), ' 7°')
  assert.equal(number(-1), '-1°')
  assert.equal(number(12), '12°')
  assert.equal(number(104), '104°')
})

test('the stylesheet draws medium icons, repeat justify, tabular text and hidden pads', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  assert.match(css, /\.hd2-icon\[data-size="medium"\]\s*\{[^}]*width:\s*calc\(var\(--hd2-icon\) \* 0\.75\)/)
  // A repeat draws as a stack (data-repeat), so it takes the stack's justify rules.
  for (const [justify, value] of [['between', 'space-between'], ['center', 'center'], ['end', 'flex-end']])
    assert.match(css, new RegExp(`\\.hd2-stack\\[data-justify="${justify}"\\]\\s*\\{[^}]*justify-content:\\s*${value}`))
  const primitives = readFileSync(new URL('../src/v2/primitives.tsx', import.meta.url), 'utf8')
  assert.match(primitives, /data-repeat=""[^>]*data-justify=\{node\.justify\}|data-justify=\{node\.justify\}[^>]*data-repeat=""/)
  assert.match(css, /\.hd2-text\[data-tabular="true"\]\s*\{[^}]*tabular-nums/)
  assert.match(css, /\.hd2-pad\s*\{[^}]*visibility:\s*hidden/)
})

test('min and max keep the items where holds, up to limit', () => {
  const days = [[0, 40, 10], [1, 31, 25], [2, 30, 24], [3, 33, 26], [4, 29, 20]].map(([offset, high, low]) => ({ time: new Date(2026, 11, 12 + offset, 12).toISOString(), high, low }))
  const s = { ...scope('en-GB'), inputs: { weather: { availability: 'ready', value: { daily: days } } } }
  const ahead = { op: 'compare', cmp: 'gte', args: [{ op: 'format', value: { bind: 'item.time' }, style: 'dayOffset' }, 1] }
  const list = { bind: 'weather.daily' }
  assert.equal(evaluate({ op: 'max', list, field: 'high' }, s), 40)
  assert.equal(evaluate({ op: 'max', list, field: 'high', where: ahead }, s), 33)
  assert.equal(evaluate({ op: 'max', list, field: 'high', where: ahead, limit: 2 }, s), 31)
  assert.equal(evaluate({ op: 'min', list, field: 'low', where: ahead, limit: 3 }, s), 24)
  assert.equal(evaluate({ op: 'min', list, field: 'low', where: { op: 'compare', cmp: 'gte', args: [{ op: 'format', value: { bind: 'item.time' }, style: 'dayOffset' }, 9] } }, s), null)
})
