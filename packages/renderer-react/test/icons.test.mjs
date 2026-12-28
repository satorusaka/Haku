import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { iconNames, isIconName } from '@haku/contracts'
import { weatherConditionIcons } from '@haku/contracts/widgets'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { alwaysFilled, chromeIcons, suggestedIcons } from '../src/display/icon-sources.ts'
import { iconData, namedIcons } from '../src/display/icons.ts'

test('the generated icon files match icon-sources.ts and the pinned Material Symbols release', () => {
  execFileSync(process.execPath, [new URL('../scripts/build-icons.ts', import.meta.url).pathname, '--check'], { stdio: 'pipe' })
})

test('every Material Symbols Rounded glyph has a name, in Google\'s spelling', () => {
  assert.ok(iconNames.length > 4000, `${iconNames.length} names`)
  for (const name of iconNames) assert.match(name, /^[a-z0-9]+(?:_[a-z0-9]+)*$/, name)
  for (const name of ['mode_fan', 'thermostat', 'ac_unit', '3d_rotation', 'lightbulb']) assert.ok(isIconName(name), name)
  for (const name of ['bulb', 'mode-fan', 'Thermostat', '', 42, undefined]) assert.equal(isIconName(name), false, String(name))
})

test('every bundled icon is a catalog name with a Regular and a Fill drawing', () => {
  assert.deepEqual(Object.keys(namedIcons).sort(), [...new Set([...suggestedIcons, ...chromeIcons, ...Object.values(weatherConditionIcons)])].sort())
  for (const [name, icon] of Object.entries(namedIcons)) {
    assert.ok(isIconName(name), `${name} is not a Material Symbols name`)
    assert.ok(icon.regular.length && icon.fill.length, `${name} is missing a weight`)
    for (const d of [...icon.regular, ...icon.fill]) assert.match(d, /^[Mm][\d.,\sA-Za-z+-]+$/, `${name} has odd path data`)
  }
})

test('a valid name the renderer has no drawing for yet looks up as nothing', () => {
  assert.equal(iconData('mode_fan'), namedIcons.mode_fan)
  assert.equal(iconData('bulb'), undefined)
  assert.ok(isIconName('kitchen'))
  assert.equal(iconData('kitchen'), undefined)
})

test('identifies every static Fill pair and keeps media transport always filled', () => {
  const identical = [
    'arrow_downward', 'south_west', 'south_east', 'arrow_back', 'arrow_forward', 'arrows_outward',
    'monitoring', 'battery_full', 'battery_low', 'blinds', 'bluetooth', 'show_chart', 'keyboard_arrow_down', 'chevron_left', 'chevron_right',
    'keyboard_arrow_up', 'thermostat_auto', 'close', 'fan_indirect', 'fan_focus', 'first_page', 'swap_vert', 'horizontal_align_center', 'last_page',
    'remove', 'more_horiz', 'music_note',
    'add', 'power_settings_new', 'refresh', 'repeat', 'repeat_one', 'restaurant', 'shuffle', 'tune', 'ac_unit', 'device_thermostat',
    'thermometer_minus', 'thermometer_add', 'vertical_align_bottom', 'vertical_align_center', 'vertical_align_top', 'sensors', 'directions_walk', 'wifi', 'wifi_off', 'air',
    ...alwaysFilled,
  ]
  const staticNames = suggestedIcons.filter(name => JSON.stringify(namedIcons[name].regular) === JSON.stringify(namedIcons[name].fill))
  assert.deepEqual([...staticNames].sort(), identical.sort())
})

test('the closed drawings differ from the matching open drawings', () => {
  for (const [open, closed] of [['blinds', 'blinds_closed'], ['curtains', 'curtains_closed'], ['door_front', 'door_open']]) {
    assert.notDeepEqual(namedIcons[open].regular, namedIcons[closed].regular)
    assert.notDeepEqual(namedIcons[open].fill, namedIcons[closed].fill)
  }
})

// Studio, the Display Runtime shell (ADR-037, amended 6 December 2026) and the site draw Hugeicons; widgets and the renderer don't.
// The Material package is read only by the Node-side catalog reader in contracts (Studio's build, the generator, the server).
test('Studio, the display shell and the site own Hugeicons and the contracts catalog reader owns the Material source dependency', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const materialPackage = '@iconify-json/material-symbols'
  let catalogImports = 0
  for (const directory of ['apps', 'packages']) {
    for (const item of readdirSync(resolve(root, directory), { withFileTypes: true, recursive: true })) {
      if (!item.isFile() || !/\.(?:[mc]?[jt]sx?|json)$/.test(item.name)) continue
      const path = resolve(item.parentPath, item.name).slice(root.length)
      if (/(?:^|\/)(?:node_modules|dist(?:-visual)?|test-results|test)(?:\/|$)/.test(path)) continue
      if (item.name.endsWith('.json') && item.name !== 'package.json') continue
      const source = readFileSync(resolve(root, path), 'utf8')
      assert.doesNotMatch(source, /['"]@phosphor-icons\//, path)
      if (/['"]@hugeicons\//.test(source)) assert.ok(['apps/studio-web/', 'apps/display/', 'apps/site/'].some(app => path.startsWith(app)), path)
      if (!source.includes("'"+materialPackage) && !source.includes('"'+materialPackage)) continue
      if (path === 'packages/contracts/src/icon-catalog.node.ts') {
        catalogImports++
      } else {
        assert.equal(path, 'packages/contracts/package.json')
        const manifest = JSON.parse(source)
        assert.ok(manifest.dependencies[materialPackage])
      }
    }
  }
  assert.equal(catalogImports, 1)
})

test('every icon a built-in names in its preview or defaults is bundled, so catalog previews draw (HAK-354)', () => {
  const builtins = JSON.parse(readFileSync(new URL('../../../apps/server/src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
  for (const widget of builtins) {
    const named = [
      ...Object.values(widget.settings).filter(setting => setting.kind === 'icon').map(setting => setting.default),
      ...Object.entries(widget.preview?.settings ?? {}).filter(([key]) => widget.settings[key]?.kind === 'icon').map(([, name]) => name),
    ]
    for (const name of named) assert.ok(Object.hasOwn(namedIcons, name), `${widget.key}: ${name}`)
  }
})
