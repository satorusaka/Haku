import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { iconNamesIn, imageNamesIn } from '@haku/contracts'
import { packExtensionFile, readExtensionFile } from '@haku/extension-host/extension-file'
import { image, rule, stack, widget } from '../src/widgets/index.ts'
import { buildRelease, ExtensionProblem } from '../src/release-files.ts'

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#7a1fa2"/></svg>'
const logo = source => widget('demo.bus.logo', '1.0.0', 'Logo', [], { '2x2': stack({ axis: 'vertical' }, image(source, rule(), 'Logo')) })

async function extension(t, files, source = 'demo.bus:operator') {
  const folder = await mkdtemp(join(tmpdir(), 'haku-images-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  await mkdir(join(folder, 'images'))
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(folder, 'images', name), bytes)
  return () => buildRelease(folder, { id: 'demo.bus', title: 'Bus', repository: 'demo/bus', version: '1.0.0', haku: '0.4.0', images: 'images', widgets: [logo(source)] })
}

test('an image source is not an icon name', () => {
  const tree = { type: 'column', children: [{ type: 'image', source: 'demo.bus:operator' }, { type: 'icon', name: 'demo.bus:stop' }] }
  assert.deepEqual([...iconNamesIn(tree)].filter(name => name.includes(':')), ['demo.bus:stop'])
  assert.deepEqual([...imageNamesIn(tree)], ['demo.bus:operator'])
})

test('SVG, PNG and WebP images go into the release and read back', async t => {
  const webp = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#fff' } }).webp().toBuffer()
  const built = await (await extension(t, { 'operator.svg': svg, 'operator.dark.webp': webp }))()
  const { file, dark } = built.manifest.images.operator
  assert.equal(file.path, 'release/images/operator.png')
  assert.equal(dark.path, 'release/images/operator.dark.webp')
  // The SVG is drawn at the most Haku keeps.
  assert.deepEqual(await sharp(built.files.get(file.path)).metadata().then(({ width, height, format }) => [format, width, height]), ['png', 1024, 512])
  const read = await readExtensionFile(packExtensionFile(built.files))
  assert.deepEqual(Object.keys(read.images), ['operator'])
  assert.deepEqual([read.images.operator.file.width, read.images.operator.dark.width], [1024, 40])
})

test('a widget may show only its own extension\'s images, and only ones the release has', async t => {
  for (const source of ['demo.other:operator', 'demo.bus:missing']) {
    await assert.rejects((await extension(t, { 'operator.svg': svg }, source))(), /only its own extension's images/)
  }
})

test('images that aren\'t pictures are refused with the file', async t => {
  try {
    await (await extension(t, { 'operator.png': 'not a png', 'Bad.png': 'x', 'lone.dark.svg': svg }))()
    assert.fail('The build should have been refused.')
  } catch (error) {
    assert.ok(error instanceof ExtensionProblem, String(error))
    const text = error.problems.join('\n')
    assert.match(text, /images\/operator\.png: /)
    assert.match(text, /images\/Bad\.png: name images in lower case/)
    assert.match(text, /images\/lone\.dark\.svg: there is no lone/)
  }
})
