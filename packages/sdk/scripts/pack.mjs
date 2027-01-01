// Compiles haku-sdk into one installable package: node packages/sdk/scripts/pack.mjs [output folder]
//
// Node doesn't run TypeScript inside node_modules, so the package ships JavaScript, with Haku's internal packages
// bundled in, their types, and the preview and fit pages already built. Prints the path of the .tgz.
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { readTemplate } from '../src/init.ts'
import { buildIconDrawings, buildPage, pageNames } from '../src/pages.ts'
import { authorText } from './docs/author-text.mjs'
import { packagedPages } from './docs/pages.mjs'

const sdk = fileURLToPath(new URL('..', import.meta.url))
const packages = dirname(sdk.replace(/\/$/, ''))
const output = resolve(process.argv[2] ?? join(sdk, 'dist'))
const folder = join(output, 'package')
const source = JSON.parse(await readFile(join(sdk, 'package.json'), 'utf8'))
const host = JSON.parse(await readFile(join(packages, 'extension-host/package.json'), 'utf8'))
const repository = JSON.parse(await readFile(join(packages, '../package.json'), 'utf8'))

const entries = {
  widgets: 'src/widgets/index.ts', runtime: 'src/runtime-module.ts', extension: 'src/extension.ts', testing: 'src/testing.ts', cli: 'src/cli/main.ts',
}
const { esbuild, 'playwright-core': playwright, sharp, svgo, svgpath } = source.dependencies
const { '@haku/contracts': _, ...engine } = host.dependencies
const dependencies = Object.fromEntries(Object.entries({ ...engine, esbuild, 'playwright-core': playwright, sharp, svgo, svgpath }).sort(([a], [b]) => a < b ? -1 : 1))

await rm(folder, { recursive: true, force: true })
await mkdir(join(folder, 'lib/pages'), { recursive: true })

// Everything lands flat in lib/, because the sandbox and calendar processes may read only the folder it starts from.
await build({
  absWorkingDir: sdk,
  entryPoints: { ...entries, runner: '../extension-host/src/runner.ts', 'calendar-worker': '../extension-host/src/calendar-worker.ts', 'answer-worker': '../extension-host/src/answer-worker.ts' },
  outdir: join(folder, 'lib'), entryNames: '[name]', chunkNames: 'chunk-[hash]',
  bundle: true, splitting: true, format: 'esm', platform: 'node', target: 'node22.18',
  external: [...Object.keys(dependencies), 'vite'],
  legalComments: 'none', logLevel: 'warning',
})
await cp(join(packages, 'extension-host/src/sandbox-globals.js'), join(folder, 'lib/sandbox-globals.js'))

await writeFile(join(folder, 'lib/template.json'), JSON.stringify(readTemplate()))

const pages = await Promise.all(pageNames.map(async name => [name, await buildPage(name)]))
for (const [name, { js }] of pages) await writeFile(join(folder, `lib/pages/${name}.js`), js)
if (new Set(pages.map(([, { css }]) => css)).size !== 1) throw Error('The pages have different styles, and the package ships one stylesheet.')
await writeFile(join(folder, 'lib/pages/page.css'), pages[0][1].css)
await writeFile(join(folder, 'lib/pages/icons.json.gz'), await buildIconDrawings())
// The preview page has the fit page's libraries and more.
await writeFile(join(folder, 'LIBRARY_LICENSES.md'), pages.find(([name]) => name === 'preview')[1].licenses)

// Types: one .d.ts per source file, with Haku's internal packages addressed by path.
const types = join(folder, 'types')
execFileSync(process.execPath, [join(packages, '../node_modules/typescript/bin/tsc'), '-p', join(sdk, 'scripts/tsconfig.types.json'), '--outDir', types], { stdio: 'inherit' })
const internal = [
  [/^@haku\/contracts$/, 'contracts/src/index.js'], [/^@haku\/contracts\/widgets$/, 'contracts/src/widgets/index.js'], [/^@haku\/extension-host\/(.+)$/, 'extension-host/src/$1.js'],
]
for (const file of (await readdir(types, { recursive: true })).filter(name => name.endsWith('.d.ts'))) {
  const text = await readFile(join(types, file), 'utf8')
  await writeFile(join(types, file), authorText(text).replace(/(from |import\()(["'])([^"']+)\2/g, (whole, before, quote, name) => {
    const [pattern, path] = internal.find(([pattern]) => pattern.test(name)) ?? []
    if (path) {
      const to = posix.relative(dirname(file), name.replace(pattern, path))
      return `${before}${quote}${to.startsWith('.') ? to : `./${to}`}${quote}`
    }
    if (name.startsWith('@haku/')) throw Error(`${file} imports ${name}, which the package doesn't have.`)
    return name.startsWith('.') ? `${before}${quote}${name.replace(/\.ts$/, '.js')}${quote}` : whole
  }))
}

// Declares globals, so it is no module TypeScript would write a declaration for.
await cp(join(sdk, 'src/sandbox.d.ts'), join(types, 'sandbox.d.ts'))

const typesOf = name => `./types/${relative(packages, join(sdk, entries[name])).replace(/\.ts$/, '.d.ts')}`
await writeFile(join(folder, 'package.json'), JSON.stringify({
  name: source.name, version: source.version, description: 'Build and test extensions for Haku smart displays.', license: 'MIT', type: 'module',
  repository: { type: 'git', url: 'git+https://github.com/satorusaka/Haku.git', directory: 'packages/sdk' },
  engines: repository.engines,
  bin: { haku: './lib/cli.js' },
  exports: {
    ...Object.fromEntries(['widgets', 'runtime', 'extension', 'testing'].map(name => [`./${name}`, { types: typesOf(name), default: `./lib/${name}.js` }])),
    './sandbox': { types: './types/sandbox.d.ts' },
  },
  dependencies,
}, null, 2) + '\n')
await cp(join(sdk, 'README.md'), join(folder, 'README.md'))
for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) await cp(join(packages, '..', name), join(folder, name))

// The guide and the reference, for people and coding agents who read it beside the code.
for (const [path, text] of await packagedPages()) {
  await mkdir(dirname(join(folder, 'docs', path)), { recursive: true })
  await writeFile(join(folder, 'docs', path), text)
}

const [{ filename, size, unpackedSize }] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', output], { cwd: folder }))
console.error(`${filename}: ${Math.round(size / 1024)} KB, ${Math.round(unpackedSize / 1024)} KB unpacked`)
console.log(join(output, filename))
