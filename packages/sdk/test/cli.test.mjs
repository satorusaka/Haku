// The `haku` command on the sample extension, copied into a folder of its own.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { iconNames } from '@haku/contracts'
import { readExtensionFile } from '@haku/extension-host/extension-file'
import { guideFiles } from '../scripts/guide.mjs'

const repository = fileURLToPath(new URL('../../..', import.meta.url))
const cli = join(repository, 'packages/sdk/src/cli/main.ts')
const env = { ...process.env, HAKU_FIT_BROWSER: '/nowhere/chromium' }

async function sample(t) {
  const root = await mkdtemp(join(tmpdir(), 'haku-cli-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const name of ['haku.config.ts', 'package.json', 'src']) await cp(join(repository, 'examples/air-quality', name), join(root, name), { recursive: true })
  await mkdir(join(root, 'node_modules'))
  await symlink(join(repository, 'packages/sdk'), join(root, 'node_modules/haku-sdk'))
  return {
    root,
    haku: (...args) => new Promise(resolve => execFile(process.execPath, [cli, ...args], { cwd: root, env }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }))),
    edit: async (name, from, to) => {
      const text = await readFile(join(root, name), 'utf8')
      assert.ok(text.includes(from), `${name} has ${from}`)
      await writeFile(join(root, name), text.replace(from, to))
    },
  }
}

test('build writes the release, and removes only what an earlier build left', async t => {
  const { root, haku } = await sample(t)
  await mkdir(join(root, 'release'))
  await writeFile(join(root, 'release/demo.air-quality.old.widget.json'), '{}')
  await writeFile(join(root, 'release/NOTES.md'), 'mine')
  assert.deepEqual(await haku('build'), { code: 0, stdout: '✓ Built Air quality 1.0.0 · 1 widget · module 4 KB\n', stderr: '' })
  assert.deepEqual((await readdir(join(root, 'release'))).sort(), ['NOTES.md', 'demo.air-quality.level.widget.json', 'runtime.js'])
  const first = await readFile(join(root, 'haku-extension.json'), 'utf8')
  assert.equal(JSON.parse(first).sdk, JSON.parse(await readFile(join(repository, 'packages/sdk/package.json'), 'utf8')).version)
  await haku('build')
  assert.equal(await readFile(join(root, 'haku-extension.json'), 'utf8'), first)
})

test('build and preview take complications, and say when one is in the wrong list or needs a newer Haku', async t => {
  const { root, haku, edit } = await sample(t)
  await writeFile(join(root, 'src/dust.ts'), `import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
const air = input('air', 'sensor.number.v1')
export default defineComplication({ key: 'demo.air-quality.dust', release: '1.0.0', title: 'Dust', shape: 'inline', inputs: [air],
  content: { icon: 'air', text: concat('Dust ', fmt.number(air.field('value'), 1)), spoken: 'Dust outside', short: 'Dust' } })
`)
  await edit('haku.config.ts', "import widget from './src/widget.ts'", "import widget from './src/widget.ts'\nimport dust from './src/dust.ts'")
  await edit('haku.config.ts', 'widgets: [widget],', 'widgets: [widget, dust],')
  assert.match((await haku('build')).stderr, /Complications go in complications/)
  await edit('haku.config.ts', 'widgets: [widget, dust],', 'widgets: [widget], complications: [widget],')
  assert.match((await haku('build')).stderr, /Widgets go in widgets/)
  await edit('haku.config.ts', 'complications: [widget],', 'complications: [dust],')
  assert.match((await haku('build')).stderr, /A complication needs Haku 0\.3\.0/)
  await edit('haku.config.ts', "haku: '0.2.0'", "haku: '0.3.0'")
  assert.deepEqual(await haku('build'), { code: 0, stdout: '✓ Built Air quality 1.0.0 · 1 widget · 1 complication · module 4 KB\n', stderr: '' })
  assert.ok((await readdir(join(root, 'release'))).includes('demo.air-quality.dust.complication.json'))
  assert.equal(JSON.parse(await readFile(join(root, 'haku-extension.json'), 'utf8')).complications.length, 1)
  await edit('src/dust.ts', "air.field('value')", "air.field('nope')")
  assert.match((await haku('build')).stderr, /demo\.air-quality\.dust .*\n\s+.*src\/dust\.ts:\d+/)
})

test('build asks for the oldest Haku, and refuses one this haku-sdk no longer builds for', async t => {
  const { root, haku, edit } = await sample(t)
  assert.deepEqual((await haku('build')).code, 0)
  assert.deepEqual(JSON.parse(await readFile(join(root, 'haku-extension.json'), 'utf8')).compatibility, { serverMajor: 1, haku: '0.2.0' })
  await edit('haku.config.ts', "haku: '0.2.0'", "haku: '0.1.0'")
  assert.match((await haku('build')).stderr, /0\.2\.0 is the oldest Haku this haku-sdk builds for/)
  await edit('haku.config.ts', "haku: '0.1.0'", "haku: '^0.2.0'")
  assert.match((await haku('build')).stderr, /Name a Haku release, such as 0\.2\.0/)
  await edit('haku.config.ts', "  haku: '^0.2.0',\n", '')
  assert.match((await haku('build')).stderr, /name the oldest Haku the extension works on/)
})

test('build copies the icon into the release, and refuses one that is missing or the wrong size', async t => {
  const { root, haku, edit } = await sample(t)
  await edit('haku.config.ts', "version: '1.0.0'", "version: '1.0.0', iconFile: 'icon.png'")
  assert.match((await haku('build')).stderr, /iconFile: there is no icon\.png/)
  const icon = Buffer.alloc(33)
  icon.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  icon.write('IHDR', 12, 'latin1')
  icon.writeUInt32BE(512, 16)
  await writeFile(join(root, 'icon.png'), icon)
  assert.match((await haku('build')).stderr, /512×512 PNG of at most 256 KB/)
  icon.writeUInt32BE(512, 20)
  await writeFile(join(root, 'icon.png'), icon)
  assert.equal((await haku('build')).code, 0)
  assert.deepEqual(await readFile(join(root, 'release/icon.png')), icon)
  assert.equal(JSON.parse(await readFile(join(root, 'haku-extension.json'), 'utf8')).iconFile.path, 'release/icon.png')
})

test('pack writes one file a Haku server can read, and leaves the release alone', async t => {
  const { root, haku } = await sample(t)
  const { code, stdout, stderr } = await haku('pack')
  assert.equal(code, 0, stderr)
  assert.match(stdout, /^✓ Packed Air quality 1\.0\.0 · 1 widget · module 4 KB\n  air-quality-1\.0\.0\.haku · \d+ KB\n$/)
  assert.ok(!(await readdir(root)).includes('release'))
  const { manifest, widgets, runtimeModule } = await readExtensionFile(await readFile(join(root, 'air-quality-1.0.0.haku')))
  assert.deepEqual([manifest.id, widgets.length, typeof runtimeModule], ['demo.air-quality', 1, 'string'])
})

test('check points at the author’s line, and writes nothing', async t => {
  const { root, haku, edit } = await sample(t)
  await edit('src/widget.ts', "level.field('value')", "level.field('nope')")
  const { code, stderr } = await haku('check')
  assert.equal(code, 1)
  assert.match(stderr, /✗ demo\.air-quality\.level .*FIELD_MISSING/)
  assert.match(stderr, /src\/widget\.ts:\d+:\d+/)
  assert.ok(!(await readdir(root)).includes('release'))
})

test('check names a Node API in the module, and a wrong config, without a stack trace', async t => {
  const { haku, edit } = await sample(t)
  await edit('src/module.ts', 'import {', "import 'node:fs'\nimport {")
  assert.match((await haku('check')).stderr, /^✗ src\/module\.ts:1:\d+ "node:fs" is a Node API/)
  await edit('haku.config.ts', "purpose: 'Air quality'", "purpose: ''")
  await edit('src/module.ts', "import 'node:fs'\n", '')
  const { code, stderr } = await haku('check')
  assert.equal(code, 1)
  assert.match(stderr, /^✗ runtime\/network\/0\/purpose: /)
  assert.doesNotMatch(stderr, /at .*\.ts/)
})

test('verify fails on files that don’t match the source, a module that can’t start and a missing browser', async t => {
  const { haku, edit } = await sample(t)
  await haku('build')
  await edit('haku.config.ts', "version: '1.0.0'", "version: '1.0.1'")
  await edit('src/module.ts', 'const levels', "throw new Error('broken at load')\nconst levels")
  const { code, stdout } = await haku('verify')
  assert.equal(code, 1)
  assert.match(stdout, /✓ Haku accepts the release/)
  assert.match(stdout, /✗ The built files match the source\n {4}release\/runtime\.js is out of date\. Run haku build\.\n {4}haku-extension\.json is out of date/)
  assert.match(stdout, /✗ The module starts in the sandbox\n {4}.*broken at load/)
  assert.match(stdout, /✗ Every widget fits at every size\n {4}No browser could start/)
  assert.doesNotMatch(stdout, /ready to publish/)
})

test('an element’s place in the source is known after a build, for the fit check to name', async t => {
  const { root } = await sample(t)
  const { buildRelease } = await import('../src/release-files.ts')
  const { widgets: [widget], sourceOf } = await buildRelease(root)
  assert.match(sourceOf(widget.key, '/layouts/0/root'), /src\/widget\.ts:\d+:\d+$/)
  assert.equal(sourceOf('demo.other', '/layouts/0/root'), undefined)
})

test('preview serves the widgets to this machine only, and follows edits', async t => {
  const { root, edit } = await sample(t)
  const child = spawn(process.execPath, [cli, 'preview', '--port', '0'], { cwd: root, env })
  t.after(async () => { child.kill(); if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => child.once('exit', resolve)) })
  const port = await new Promise((resolve, reject) => {
    let text = ''
    child.stdout.on('data', data => { text += data; const found = /127\.0\.0\.1:(\d+)/.exec(text); if (found) resolve(Number(found[1])) })
    child.once('exit', () => reject(Error('preview stopped')))
  })
  const get = (path, host) => new Promise((resolve, reject) => request({ port, path, host: '127.0.0.1', headers: host ? { host } : {} }, response => { response.resume(); resolve(response.statusCode) }).on('error', reject).end())
  assert.equal(await get('/'), 200)
  assert.equal(await get('/page.js'), 200)
  assert.equal(await get('/', 'elsewhere.example'), 403)
  const icons = await (await fetch(`http://127.0.0.1:${port}/icons.json`)).json()
  assert.ok(icons.checklist.regular.length && icons.deployed_code.fill.length)
  assert.deepEqual([...iconNames].filter(name => !icons[name]?.regular.length), [], 'every icon a widget may name has a drawing')

  const updates = await fetch(`http://127.0.0.1:${port}/updates`)
  const reader = updates.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  const next = async () => {
    while (!text.includes('\n\n')) text += (await reader.read()).value
    const [event] = text.split('\n\n', 1)
    text = text.slice(event.length + 2)
    return JSON.parse(event.slice('data: '.length))
  }
  assert.equal((await next()).widgets[0].title, 'Air quality')
  await edit('src/widget.ts', "'1.0.0', 'Air quality'", "'1.0.0', 'Dust'")
  assert.equal((await next()).widgets[0].title, 'Dust')
  await edit('src/widget.ts', "level.field('value')", "level.field('nope')")
  const broken = await next()
  assert.equal(broken.widgets[0].title, 'Dust', 'the last widgets that worked stay up')
  assert.match(broken.problems[0], /FIELD_MISSING/)
  await reader.cancel()
})

test('init starts an extension that builds, with the author’s name and repository in it', async t => {
  const { root, haku } = await sample(t)
  const made = await haku('init', 'haku-bus-times', '--repository', 'https://github.com/Example/haku-bus-times')
  assert.equal(made.code, 0, made.stderr)
  assert.match(made.stdout, /Made Bus times in .*haku-bus-times\n[^]*cd haku-bus-times\n {2}npm install/)
  assert.deepEqual(await haku('build', 'haku-bus-times'), { code: 0, stdout: '✓ Built Bus times 1.0.0 · 1 widget · module 4 KB\n', stderr: '' })
  const manifest = JSON.parse(await readFile(join(root, 'haku-bus-times/haku-extension.json'), 'utf8'))
  assert.deepEqual([manifest.id, manifest.title, manifest.repository, manifest.compatibility.haku], ['example.bus-times', 'Bus times', 'example/haku-bus-times', '0.2.0'])
  const { name, devDependencies } = JSON.parse(await readFile(join(root, 'haku-bus-times/package.json'), 'utf8'))
  assert.deepEqual([name, Object.keys(devDependencies)], ['haku-bus-times', ['typescript', '@types/node', 'haku-sdk']])
  const again = await haku('init', 'haku-bus-times', '--repository', 'example/haku-bus-times')
  assert.match(again.stderr, /already has an extension/)
})

test('init takes an odd name, and writes nothing over what is there or without a repository', async t => {
  const { root, haku } = await sample(t)
  assert.equal((await haku('init', 'one', '--name', "Bob's \\ buses", '--repository', 'haku/one')).code, 0)
  assert.match((await haku('build', 'one')).stdout, /Built Bob's \\ buses 1\.0\.0/)
  assert.equal(JSON.parse(await readFile(join(root, 'one/haku-extension.json'), 'utf8')).id, 'my.haku.one')
  assert.match((await haku('init')).stderr, /Name a folder/)
  assert.match((await haku('init', 'two')).stderr, /--repository: Name the GitHub repository/)
  await mkdir(join(root, 'three'))
  await writeFile(join(root, 'three/package.json'), '{}')
  assert.match((await haku('init', 'three', '--repository', 'example/three')).stderr, /package\.json is already there\. Nothing was written/)
  assert.deepEqual(await readdir(join(root, 'three')), ['package.json'])
  assert.ok(!(await readdir(root)).includes('two'))
})

test('the getting started guide prints the sample extension', async () => {
  const files = await guideFiles()
  assert.deepEqual([...files.keys()].sort(), ['haku.config.ts', 'src/module.ts', 'src/tsconfig.json', 'src/widget.ts', 'test/module.test.ts', 'tsconfig.json'])
  for (const [name, text] of files) assert.equal(text, await readFile(join(repository, 'examples/air-quality', name), 'utf8'), name)
})

test('an unknown command and a folder without a config say what to do', async t => {
  const { haku } = await sample(t)
  assert.match((await haku('biuld')).stderr, /There is no "haku biuld"/)
  assert.match((await haku('check', 'src')).stderr, /There is no haku\.config\.ts/)
})
