import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readExtensionFile, packExtensionFile } from '@haku/extension-host/extension-file'
import { svgIconPaths } from '../src/icons.ts'
import { buildRelease, ExtensionProblem } from '../src/release-files.ts'

const svg = (body, box = '0 0 24 24') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`

async function extension(t, icons) {
  const folder = await mkdtemp(join(tmpdir(), 'haku-icons-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  await mkdir(join(folder, 'icons'))
  for (const [name, text] of Object.entries(icons)) await writeFile(join(folder, 'icons', name), text)
  return () => buildRelease(folder, { id: 'demo.bus', title: 'Bus', repository: 'demo/bus', version: '1.0.0', haku: '0.4.0', icons: 'icons' })
}
const problems = async build => {
  try { await build() } catch (error) { assert.ok(error instanceof ExtensionProblem, String(error)); return error.problems.join('\n') }
  assert.fail('The build should have been refused.')
}

test('SVG shapes, groups and transforms come out as path data on the 24 grid', () => {
  assert.deepEqual(svgIconPaths(svg('<g transform="translate(4 4)"><rect width="40" height="30"/></g><path d="M0 0h2v2H0z" fill="none"/>', '0 0 48 48'), 'a.svg'),
    ['M2 2h20v15H2z'])
  const [circle] = svgIconPaths(svg('<circle cx="12" cy="12" r="10"/>'), 'b.svg')
  assert.equal(circle, 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20')
  // Material's own downloads use a 960 grid with a negative origin.
  const [material] = svgIconPaths(svg('<path d="M80-80h800v-800H80z"/>', '0 -960 960 960'), 'c.svg')
  assert.equal(material, 'M2 22h20v-20H2z')
})

test('what an icon can\'t be is refused with the file and a way out', () => {
  const refused = [
    [svg('<path d="M2 2L22 22" stroke="#000" stroke-width="2"/>'), /Outline the stroke/],
    [svg('<defs><linearGradient id="g"/></defs><path fill="url(#g)" d="M2 2h20v20H2z"/>'), /gradient/],
    [svg('<path opacity=".5" d="M2 2h20v20H2z"/>'), /opacity/],
    [svg('<text>Hi</text>'), /text/],
    [svg('<image href="a.png"/>'), /bitmap/],
    [svg('<path fill-rule="evenodd" d="M2 2h20v20H2zM6 6h12v12H6z"/>'), /evenodd/],
    [svg('<path d="M2 2h20v20H2z"/>', '0 0 48 24'), /square viewBox/],
    [svg(''), /nothing filled/],
  ]
  for (const [text, message] of refused) assert.throws(() => svgIconPaths(text, 'x.svg'), error => message.test(error.message) && error.message.startsWith('x.svg: '))
})

test('a folder of SVGs becomes the release\'s icons.json, and reads back', async t => {
  const build = await extension(t, {
    'bus_double_deck.svg': svg('<path d="M4 4h16v16H4z"/>'),
    'bus_double_deck.fill.svg': svg('<path d="M3 3h18v18H3z"/>'),
    'stop.svg': svg('<circle cx="12" cy="12" r="8"/>'),
    'icons.json': JSON.stringify({ bus_double_deck: { label: 'Double-decker bus', keywords: ['bus'] } }),
  })
  const built = await build()
  assert.equal(built.manifest.icons.path, 'release/icons.json')
  const set = JSON.parse(built.files.get('release/icons.json'))
  assert.deepEqual(set, { formatVersion: 1, icons: {
    bus_double_deck: { label: 'Double-decker bus', keywords: ['bus'], regular: ['M4 4h16v16H4z'], fill: ['M3 3h18v18H3z'] },
    stop: { label: 'Stop', regular: [set.icons.stop.regular[0]] },
  } })
  const read = await readExtensionFile(packExtensionFile(built.files))
  assert.deepEqual(read.icons, set.icons)
})

test('every problem in the folder is listed at once', async t => {
  const listed = await problems(await extension(t, {
    'Bus.svg': svg('<path d="M4 4h16v16H4z"/>'),
    'lone.fill.svg': svg('<path d="M4 4h16v16H4z"/>'),
    'line.svg': svg('<path d="M2 2L22 22" stroke="#000"/>'),
    'icons.json': JSON.stringify({ gone: { label: 'Gone' } }),
  }))
  assert.match(listed, /icons\/Bus\.svg: name icons in lower case/)
  assert.match(listed, /icons\/lone\.fill\.svg: there is no lone\.svg/)
  assert.match(listed, /icons\/line\.svg: strokes/)
  assert.match(listed, /icons\/icons\.json: there is no gone\.svg/)
})
