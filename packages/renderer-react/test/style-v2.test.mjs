import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { defaultDisplayStyle, hexToOklch, litColors, referenceCellPitch, rampColor, squircleCornerBoost, styleVariables, tintColor } from '../src/v2/style.ts'
import { display, evaluate, repeatEntries, settingValues } from '../src/v2/expressions.ts'
import { readout } from '@haku/sdk/builtins'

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
  // The hour is two digits with no period on either clock.
  const at = new Date(2026, 10, 29, 14).toISOString()
  assert.equal(evaluate({ op: 'format', value: at, style: 'hour' }, { ...scope, locale: 'en-GB' }), '14')
  assert.equal(evaluate({ op: 'format', value: at, style: 'hour' }, { ...scope, locale: 'en-US' }), '02')
  assert.equal(evaluate({ op: 'format', value: new Date(2026, 10, 29, 0).toISOString(), style: 'hour' }, { ...scope, locale: 'en-US' }), '12')
  assert.equal(display(null), '—')
  assert.equal(display(true), 'On')
})

test('Readout formats the current precision, an explicit override, and the legacy default', () => {
  const expression = readout.package.layouts.find(layout => layout.footprint === '1x1').root.children[0].value
  const render = (report, override) => evaluate(expression, {
    inputs: { sensor: { availability: report ? 'ready' : 'unavailable', value: report } },
    settings: settingValues(readout.package, override === undefined ? {} : { digits: override }),
    now: new Date(), locale: 'en-GB',
  })
  assert.equal(render({ value: 22.3456, digits: 3 }), '22.346')
  assert.equal(render({ value: 22.3, digits: 6 }), '22.300000')
  assert.equal(render({ value: 22.9, digits: 0 }), '23')
  assert.equal(render({ value: 22.123, digits: 4 }, '0'), '22')
  assert.equal(render({ value: 22.123, digits: 4 }, '2'), '22.12')
  assert.equal(render({ value: 22 }), '22.0')
  assert.equal(render({ value: 22.3, digits: 99 }), '22.3')
  assert.equal(render(null), '—')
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
  const { clampBackground } = await import('../src/v2/style.ts')
  for (const color of ['#ffffff', '#000000', '#ffd400', '#3f78b0', '#4b3f8c', '#ff00ff', '#00ff88', '#59647a']) {
    const clamped = clampBackground(color)
    const { l, c } = hexToOklch(clamped)
    assert.ok(l >= 0.395 && l <= 0.565 && c <= 0.135, `${color} → ${clamped}`)
    assert.ok(contrast('#ffffff', clamped) >= 4.5, `${color} → ${clamped} ${contrast('#ffffff', clamped).toFixed(2)}`)
  }
  // Colours already in range keep their value.
  for (const board of ['#3f4b58', '#4a493c', '#59647a', '#3f78b0', '#4b3f8c']) assert.equal(clampBackground(board), board)
})

test('settings fall back to their declared defaults', () => {
  const settings = { label: { kind: 'text', label: 'Name', default: 'Desk' }, icon: { kind: 'icon', label: 'Icon', default: 'mode_fan' } }
  const manifest = { settings }
  assert.deepEqual(settingValues(manifest, {}), { label: 'Desk', icon: 'mode_fan' })
  assert.deepEqual(settingValues(manifest, { label: 'Lamp' }), { label: 'Lamp', icon: 'mode_fan' })
  const scope = { inputs: {}, settings: settingValues(manifest, {}), now: new Date('2026-11-29T12:00:00Z') }
  assert.equal(display(evaluate({ bind: 'setting.label' }, scope)), 'Desk')
  // An icon setting with no instance value resolves to the declared default, which iconFor draws (the fan).
  assert.equal(settingValues(manifest, {}).icon, 'mode_fan')
})

test('includes is true when the list holds the value', () => {
  const scope = {
    inputs: { climate: { availability: 'ready', value: { modes: ['heat', 'cool'], target: 21 } }, gone: { availability: 'unavailable', value: null } },
    settings: { modes: ['heat'] }, now: new Date('2026-11-29T12:00:00Z'),
  }
  const includes = (list, value) => evaluate({ op: 'includes', list, value }, scope)
  assert.equal(includes({ bind: 'climate.modes' }, 'cool'), true)
  assert.equal(includes({ bind: 'climate.modes' }, 'dry'), false)
  assert.equal(includes({ bind: 'gone.modes' }, 'cool'), false)
  assert.equal(includes({ bind: 'climate.target' }, 21), false)
  assert.equal(includes({ bind: 'setting.modes' }, 'heat'), true)
  assert.equal(includes({ bind: 'climate.modes' }, { bind: 'setting.modes' }), false)
})

test('capitalize upper-cases the first letter', () => {
  const scope = { inputs: {}, settings: {}, now: new Date('2026-11-29T12:00:00Z') }
  const capitalize = value => evaluate({ op: 'format', value, style: 'capitalize' }, scope)
  assert.equal(capitalize('quiet'), 'Quiet')
  assert.equal(capitalize('heat_cool'), 'Heat_cool')
  assert.equal(capitalize(''), '')
  assert.equal(capitalize(null), null)
  assert.equal(capitalize(5), null)
})

const repeatScope = (settings, inputs = {}) => ({ inputs, settings, now: new Date('2026-11-29T12:00:00Z') })

test('where filters before limit', () => {
  const scope = repeatScope({}, { list: { availability: 'ready', value: ['a', 'b', 'c', 'd'] } })
  const node = { items: { bind: 'list' }, where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'b'] }, limit: 2 }
  const entries = repeatEntries(node, { settings: {} }, scope)
  assert.deepEqual(entries.map(entry => entry.item), ['a', 'c'])
  assert.deepEqual(entries.map(entry => entry.index), [0, 1])
})

test('repeat items from default(...) read the setting, else the device', () => {
  const manifest = { settings: { options: { kind: 'list', label: 'Modes', of: { choices: { from: { input: 'control', field: 'modes' } } }, max: 4, default: null } } }
  const inputs = { control: { availability: 'ready', value: { modes: ['auto', 'dry'] } } }
  const node = { items: { op: 'default', args: [{ bind: 'setting.options' }, { bind: 'control.modes' }] }, limit: 8 }
  assert.deepEqual(repeatEntries(node, manifest, repeatScope({ options: null }, inputs)).map(entry => entry.item), ['auto', 'dry'])
  const chosen = repeatEntries(node, manifest, repeatScope({ options: ['x'] }, inputs))
  assert.deepEqual(chosen.map(entry => entry.item), ['x'])
  // A list from an input labels each item with itself and has no icon.
  assert.deepEqual(chosen.map(entry => [entry.itemLabel, entry.itemIcon]), [['x', undefined]])
})

test('a repeat over fixed choices gives each item its label and icon', () => {
  const manifest = { settings: { modes: { kind: 'list', label: 'Modes', of: { choices: [{ value: 'cool', label: 'Cool', icon: 'snowflake' }, { value: 'heat', label: 'Heat', icon: 'local_fire_department' }] }, max: 4, default: ['heat'] } } }
  const scope = repeatScope({ modes: ['cool', 'heat'] })
  const entries = repeatEntries({ items: { bind: 'setting.modes' }, limit: 8 }, manifest, scope)
  assert.deepEqual(entries.map(entry => [entry.itemLabel, entry.itemIcon]), [['Cool', 'snowflake'], ['Heat', 'local_fire_department']])
  const inside = entry => ({ ...scope, item: entry.item, index: entry.index, itemLabel: entry.itemLabel, itemIcon: entry.itemIcon })
  assert.equal(evaluate({ bind: 'item.label' }, inside(entries[0])), 'Cool')
  // A button in the repeat sends the item as its argument.
  const args = { mode: { bind: 'item' } }
  assert.deepEqual(entries.map(entry => evaluate(args.mode, inside(entry))), ['cool', 'heat'])
})

test('a list stepper moves through its options without wrapping', async () => {
  const { listOptions, stepOption, optionLabel } = await import('../src/v2/list-stepper.ts')
  const options = ['auto', 'low', 'high']
  assert.equal(stepOption(options, 'low', 1), 'high')
  assert.equal(stepOption(options, 'low', -1), 'auto')
  assert.equal(stepOption(options, 'high', 1), undefined)
  assert.equal(stepOption(options, 'auto', -1), undefined)
  assert.deepEqual(listOptions(['a', 3, null, 'b']), ['a', 'b'])
  assert.deepEqual(listOptions(undefined), [])
  assert.equal(stepOption([], 'low', 1), undefined)
  assert.equal(optionLabel('quiet'), 'Quiet')
  assert.equal(optionLabel('medium', { medium: 'Mid' }), 'Mid')
  assert.equal(optionLabel('high', { medium: 'Mid' }), 'High')
  assert.equal(optionLabel('toString', {}), 'ToString')
})

test('a value outside the options steps up to the first option and cannot step down', async () => {
  const { stepOption } = await import('../src/v2/list-stepper.ts')
  const options = ['auto', 'low', 'high']
  assert.equal(stepOption(options, 'turbo', 1), 'auto')
  assert.equal(stepOption(options, 'turbo', -1), undefined)
  assert.equal(stepOption(options, null, 1), 'auto')
})

test('climate 4×4 mode row follows the setting, filtered to what the unit offers, at most four', async () => {
  const { default: builtins } = await import('@haku/sdk/builtins')
  const manifest = builtins.climate.package
  const row = manifest.layouts.find(layout => layout.footprint === '4x4').root.children.flatMap(function find(node) { return node.type === 'repeat' ? [node] : (node.children ?? []).flatMap(find) })[0]
  assert.equal(row.limit, 4)
  const device = { modes: ['off', 'cool', 'heat', 'fan_only', 'auto'] }
  const entries = (settings, modes = device) => repeatEntries(row, manifest, { inputs: { climate: { availability: 'ready', value: modes } }, settings: settingValues(manifest, settings), now: new Date() })
  // The default, in the setting's order, without Off.
  assert.deepEqual(entries({}).map(entry => entry.item), ['auto', 'heat', 'fan_only', 'cool'])
  assert.deepEqual(entries({}).map(entry => [entry.itemLabel, entry.itemIcon]), [['Auto', 'thermostat_auto'], ['Heat', 'local_fire_department'], ['Fan', 'mode_fan'], ['Cool', 'ac_unit']])
  // A chosen mode the unit doesn't list is skipped.
  assert.deepEqual(entries({ modes: ['dry', 'cool'] }).map(entry => entry.item), ['cool'])
  assert.deepEqual(entries({ modes: ['cool', 'auto'] }).map(entry => entry.item), ['cool', 'auto'])
  // The chip for a mode sends it, and is the selected one only while the unit is on.
  const chips = [true, false].map(selected => row.template.children[selected ? 0 : 1])
  const scope = (isOn, mode) => ({ inputs: { climate: { availability: 'ready', value: { isOn, mode, modes: device.modes } } }, settings: {}, item: 'cool', now: new Date() })
  assert.deepEqual(chips.map(chip => evaluate(chip.when, scope(true, 'cool'))), [true, false])
  assert.deepEqual(chips.map(chip => evaluate(chip.when, scope(true, 'heat'))), [false, true])
  assert.deepEqual(chips.map(chip => evaluate(chip.when, scope(false, 'cool'))), [false, true])
  assert.deepEqual(chips[0].args, { mode: { bind: 'item' } })
  assert.equal(chips[0].action, 'setMode')
})

test('the selected mode disc is #18191c on Solid Dark and follows the chip-off family elsewhere', () => {
  const disc = (appearance, surface) => styleVariables({ ...defaultDisplayStyle, appearance, surface })['--hd2-chip-selected']
  assert.equal(disc('dark', 'solid'), '#18191c')
  // Light themes use the chip-off ink (#101214) at a stronger alpha than chipOff's 6%.
  assert.match(disc('light', 'solid'), /^#101214[0-9a-f]{2}$/)
  assert.ok(parseInt(disc('light', 'solid').slice(7), 16) > parseInt(styleVariables({ ...defaultDisplayStyle, appearance: 'light' })['--hd2-chip-off'].slice(7), 16))
  assert.ok(disc('dark', 'glass') && disc('light', 'glass'))
})

test('the More drawer draws its well, raised thumb and select rows from the Haku DS boards in each theme (HAK-143)', () => {
  const drawer = (surface, appearance) => {
    const vars = styleVariables({ ...defaultDisplayStyle, surface, appearance })
    return ['well', 'thumb-top', 'thumb-bottom', 'thumb-highlight', 'raised-top', 'raised-bottom', 'raised-highlight', 'led-off', 'inset'].map(name => vars[`--hd2-drawer-${name}`])
  }
  assert.deepEqual(drawer('solid', 'dark'), ['#0d0e10', '#3d3f44', '#2a2c30', '#ffffff38', '#2a2c30', '#1f2023', '#ffffff26', '#ffffff29', '#000000b3'])
  assert.deepEqual(drawer('solid', 'light'), ['#d4d4d0', '#ffffff', '#f7f7f5', '#ffffff', '#f7f7f5', '#ebebe8', '#ffffffe6', '#10121426', '#10121433'])
  assert.deepEqual(drawer('glass', 'dark'), ['#00000059', '#ffffff2e', '#ffffff1a', '#ffffff38', '#ffffff1a', '#ffffff0d', '#ffffff26', '#ffffff29', '#00000080'])
  assert.deepEqual(drawer('glass', 'light'), ['#10121414', '#ffffffe6', '#ffffffb3', '#ffffff', '#ffffffb3', '#ffffff80', '#ffffffcc', '#10121426', '#10121426'])
})

test('a light\'s warmth maps to amber at the warm end, near white in the middle and blue at the cool end', async () => {
  const { warmthColor, warmthGradient, litVariables, hexToOklch } = await import('../src/v2/style.ts')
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

test('agenda days: day names a time\'s day, and dayOffset counts days on the display\'s clock', () => {
  const now = new Date(2026, 11, 8, 22, 30)
  const scope = { inputs: {}, settings: {}, now, locale: 'en-GB' }
  const at = (day, hour) => new Date(2026, 11, day, hour).toISOString()
  const style = (value, kind) => evaluate({ op: 'format', value, style: kind }, scope)
  assert.equal(style(at(8, 23), 'dayOffset'), 0)
  assert.equal(style(at(9, 0), 'dayOffset'), 1)
  assert.equal(style(at(7, 9), 'dayOffset'), -1)
  assert.equal(style(at(8, 23), 'day'), 'Today')
  assert.equal(style(at(9, 1), 'day'), 'Tomorrow')
  assert.equal(style(at(11, 9), 'day'), 'Fri 11 Dec')
  // A number, so it compares: the agenda keeps its next few days.
  assert.equal(evaluate({ op: 'compare', cmp: 'lt', args: [{ op: 'format', value: at(10, 9), style: 'dayOffset' }, 3] }, scope), true)
  assert.equal(style('not a time', 'day'), null)
})

test('series colours are six distinct accents for each appearance', () => {
  for (const appearance of ['dark', 'light']) {
    const vars = styleVariables({ ...defaultDisplayStyle, appearance })
    const colours = [0, 1, 2, 3, 4, 5].map(index => vars[`--hd2-series-${index}`])
    assert.equal(new Set(colours).size, 6)
    assert.ok(colours.every(colour => /^#[0-9a-f]{6}$/.test(colour)))
  }
})

test('a forecast reads the week\'s span with min and max, and names days by weekday', () => {
  const daily = [{ high: 31, low: 25 }, { high: 33, low: 26 }, { high: null, low: 24 }, { high: 'n/a' }]
  const scope = { inputs: { weather: { availability: 'ready', value: { daily } } }, settings: {}, now: new Date(2026, 11, 8, 9), locale: 'en-GB' }
  assert.equal(evaluate({ op: 'min', list: { bind: 'weather.daily' }, field: 'low' }, scope), 24)
  assert.equal(evaluate({ op: 'max', list: { bind: 'weather.daily' }, field: 'high' }, scope), 33)
  assert.equal(evaluate({ op: 'max', list: [] }, scope), null)
  assert.equal(evaluate({ op: 'min', list: { bind: 'weather.gone' } }, scope), null)
  assert.equal(evaluate({ op: 'format', value: new Date(2026, 11, 10, 12).toISOString(), style: 'weekday' }, scope), 'Thu')
})

test('a bare tile takes its text colours from the backdrop, not the appearance (ADR-032 amendment, bare tiles)', () => {
  const dark = styleVariables({ ...defaultDisplayStyle, appearance: 'dark' })
  assert.equal(dark['--hd2-bare-primary'], dark['--hd2-primary'])
  const onLight = styleVariables({ ...defaultDisplayStyle, appearance: 'dark', backdrop: 'light' })
  assert.equal(onLight['--hd2-bare-primary'], styleVariables({ ...defaultDisplayStyle, appearance: 'light' })['--hd2-primary'])
  assert.match(onLight['--hd2-bare-halo'], /#ffffff/)
  assert.equal(styleVariables({ ...defaultDisplayStyle, backdrop: 'dark', lowPower: true })['--hd2-bare-halo'].split(', ').length, 1)
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  const rule = css.match(/\.hd2\[data-bare\] \{([^}]*)\}/)?.[1] ?? ''
  for (const part of ['background: none', 'box-shadow: none', 'backdrop-filter: none', 'text-shadow: var(--hd2-bare-halo)']) assert.ok(rule.includes(part), part)
  assert.ok(!/padding/.test(rule), 'a bare tile keeps its inset')
  assert.match(css, /\.hd2\[data-bare\]::before \{ content: none; \}/)
})
