import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { v2IconNames } from '@haku/contracts'
import { alwaysFilled } from '../src/v2/icon-sources.ts'
import { chromeIcons, namedIcons } from '../src/v2/icons.ts'

test('icons.generated.ts matches icon-sources.ts and the pinned Phosphor release', () => {
  execFileSync(process.execPath, [new URL('../scripts/build-icons.ts', import.meta.url).pathname, '--check'], { stdio: 'pipe' })
})

test('every Haku icon has a Regular and a Fill drawing', () => {
  assert.deepEqual(Object.keys(namedIcons).sort(), [...v2IconNames].sort())
  for (const [name, icon] of Object.entries(chromeIcons)) {
    assert.ok(icon.regular.length && icon.fill.length, `${name} is missing a weight`)
    for (const d of [...icon.regular, ...icon.fill]) assert.match(d, /^M[\d.,\sA-Za-z-]+$/, `${name} has odd path data`)
  }
})

test('state glyphs change on Fill, and media transport is always filled (ADR-032)', () => {
  for (const name of v2IconNames.filter(name => !alwaysFilled.includes(name))) {
    assert.notDeepEqual(namedIcons[name].regular, namedIcons[name].fill, `${name} looks the same in both weights`)
  }
  for (const name of alwaysFilled) assert.deepEqual(namedIcons[name].regular, namedIcons[name].fill)
})

test('the climate mode icons draw in both weights', () => {
  for (const name of ['climate-auto', 'heat-cool']) {
    assert.ok(namedIcons[name].regular.length && namedIcons[name].fill.length, `${name} is missing a weight`)
  }
})
