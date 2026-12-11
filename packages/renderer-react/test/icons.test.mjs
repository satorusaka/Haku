import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { v2IconNames } from '@haku/contracts'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { alwaysFilled } from '../src/v2/icon-sources.ts'
import { chromeIcons, namedIcons } from '../src/v2/icons.ts'

test('icons.generated.ts matches icon-sources.ts and the pinned Material Symbols release', () => {
  execFileSync(process.execPath, [new URL('../scripts/build-icons.ts', import.meta.url).pathname, '--check'], { stdio: 'pipe' })
})

test('every Haku icon has a Regular and a Fill drawing', () => {
  assert.deepEqual(Object.keys(namedIcons).sort(), [...v2IconNames].sort())
  for (const [name, icon] of Object.entries(chromeIcons)) {
    assert.ok(icon.regular.length && icon.fill.length, `${name} is missing a weight`)
    for (const d of [...icon.regular, ...icon.fill]) assert.match(d, /^[Mm][\d.,\sA-Za-z+-]+$/, `${name} has odd path data`)
  }
})

test('identifies every static Fill pair and keeps media transport always filled', () => {
  const identical = [
    'arrow-down', 'arrow-down-left', 'arrow-down-right', 'arrow-left', 'arrow-right', 'arrows-outward',
    'activity', 'battery-full', 'battery-low', 'blinds', 'bluetooth', 'chart', 'chevron-down', 'chevron-left', 'chevron-right',
    'chevron-up', 'climate-auto', 'close', 'fan-diffuse', 'fan-focus', 'first-page', 'heat-cool', 'horizontal-center', 'last-page',
    'minus', 'more-horizontal', 'music',
    'plus', 'power', 'refresh', 'repeat', 'repeat-one', 'restaurant', 'shuffle', 'sliders', 'snow', 'thermometer',
    'thermometer-cold', 'thermometer-warm', 'vertical-bottom', 'vertical-middle', 'vertical-top', 'walking', 'wifi', 'wifi-off', 'wind',
    ...alwaysFilled,
  ]
  const staticNames = v2IconNames.filter(name => JSON.stringify(namedIcons[name].regular) === JSON.stringify(namedIcons[name].fill))
  assert.deepEqual(staticNames.sort(), identical.sort())
})

test('the closed drawings differ from the matching open drawings', () => {
  for (const [open, closed] of [['blinds', 'blinds-closed'], ['curtains', 'curtains-closed'], ['door', 'door-open']]) {
    assert.notDeepEqual(chromeIcons[open].regular, chromeIcons[closed].regular)
    assert.notDeepEqual(chromeIcons[open].fill, chromeIcons[closed].fill)
  }
})

// Studio and the Display Runtime shell draw Hugeicons (ADR-037, amended 6 December 2026); widgets and the renderer don't.
test('Studio and the display shell own Hugeicons and the renderer generator owns the Material source dependency', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const materialPackage = '@iconify-json/material-symbols'
  let generatorImports = 0
  for (const directory of ['apps', 'packages']) {
    for (const item of readdirSync(resolve(root, directory), { withFileTypes: true, recursive: true })) {
      if (!item.isFile() || !/\.(?:[mc]?[jt]sx?|json)$/.test(item.name)) continue
      const path = resolve(item.parentPath, item.name).slice(root.length)
      if (/(?:^|\/)(?:node_modules|dist(?:-visual)?|test-results|test)(?:\/|$)/.test(path)) continue
      if (item.name.endsWith('.json') && item.name !== 'package.json') continue
      const source = readFileSync(resolve(root, path), 'utf8')
      assert.doesNotMatch(source, /['"]@phosphor-icons\//, path)
      if (/['"]@hugeicons\//.test(source)) assert.ok(path.startsWith('apps/studio-web/') || path.startsWith('apps/display/'), path)
      if (!source.includes("'"+materialPackage) && !source.includes('"'+materialPackage)) continue
      if (path === 'packages/renderer-react/scripts/build-icons.ts') {
        generatorImports++
      } else {
        assert.equal(path, 'packages/renderer-react/package.json')
        const manifest = JSON.parse(source)
        assert.ok(manifest.devDependencies[materialPackage])
        assert.equal(manifest.dependencies[materialPackage], undefined)
      }
    }
  }
  assert.equal(generatorImports, 1)
})
