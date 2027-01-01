#!/usr/bin/env node
// The `haku` command for extension authors. It runs the author's own trusted code (haku.config.ts and what it imports).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { standardRegistry } from '@haku/contracts/widgets'
import type { WidgetPackage, WidgetRegistry } from '@haku/contracts/widgets'
import { extensionFileName, packExtensionFile, readExtensionFile } from '@haku/extension-host/extension-file'
import { releaseIconDrawings } from '../icons.ts'
import { releaseImages } from '../images.ts'
import { ExtensionProblem, buildRelease, manifestPath, openRelease, releaseFolder } from '../release-files.ts'
import type { Release } from '../release-files.ts'
import type { Bundled } from './live.ts'
import type { PreviewState } from './preview.ts'
import { sdkVersion } from '../version.ts'

const usage = `haku ${sdkVersion}: build and test Haku extensions

  haku init <folder>      Start a new extension: a small one that works, to change into yours
                          --name "Bus times"  --repository example/haku-bus-times
  haku check [folder]     Check haku.config.ts, widgets, capabilities and module
  haku build [folder]     Write ${manifestPath} and ${releaseFolder}/
  haku preview [folder]   Show the widgets and complications in a browser, following your edits
                          --port 5181
  haku dev [folder]       Run the module in Haku's sandbox against the real service
                          --settings settings.json  --household 1.30,103.83,Asia/Singapore
                          --refreshes 2  --key <resource>  --search <setting>:<query>
                          --history sample:6h:raw:72  --photos <path, or '' for the top>
                          --calendar 2026-12-01:2027-01-01  --check
                          --report '<capability>:{"sort":"title"}'
                          --server https://haku.local  Send each save to your own Haku
                          instead, and follow it on your displays
  haku pack [folder]      Write one .haku file, to try the extension on your own Haku
                          before you publish it
  haku verify [folder]    Check a release is ready to publish. Needs Chromium or Google Chrome

For the other commands, the folder is the one with haku.config.ts: the current one by default.`

const out = (line: string) => console.log(line)
const generated = /\.(widget|complication|capability)\.json$|^runtime\.js$|^icon\.png$/
const summary = ({ manifest, widgets, complications, capabilities, module }: Release) => [
  `${manifest.title} ${manifest.version}`, `${widgets.length} widget${widgets.length === 1 ? '' : 's'}`,
  ...(complications.length ? [`${complications.length} complication${complications.length === 1 ? '' : 's'}`] : []),
  ...(capabilities.length ? [`${capabilities.length} capabilit${capabilities.length === 1 ? 'y' : 'ies'}`] : []),
  ...(module === undefined ? [] : [`module ${Math.ceil(Buffer.byteLength(module) / 1024)} KB`]),
].join(' · ')

async function check(root: string) {
  const release = await buildRelease(root)
  for (const hint of release.hints) out(`! ${hint}`)
  return release
}

/** Files in release/ that an earlier build left and this one doesn't make. Anything else there is the author's. */
async function stale(root: string, release: Release) {
  const folder = join(root, releaseFolder)
  if (!existsSync(folder)) return []
  return (await readdir(folder)).filter(name => generated.test(name) && !release.files.has(`${releaseFolder}/${name}`)).map(name => `${releaseFolder}/${name}`)
}

async function build(root: string) {
  const release = await check(root)
  for (const path of await stale(root, release)) await rm(join(root, path))
  for (const [path, bytes] of release.files) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), bytes)
  }
  out(`✓ Built ${summary(release)}`)
}

/** Packs what the source builds now, so a file never holds an old build. release/ is left as it is. */
async function pack(root: string) {
  const release = await openRelease(root)
  for (const hint of release.hints) out(`! ${hint}`)
  const file = packExtensionFile(release.files)
  await readExtensionFile(file)
  const name = extensionFileName(release.manifest)
  await writeFile(join(root, name), file)
  out(`✓ Packed ${summary(release)}`)
  out(`  ${name} · ${Math.ceil(file.length / 1024)} KB`)
}

async function verify(root: string) {
  const release = await check(root)
  const problems: string[] = []
  const step = (name: string, found: string[]) => {
    out(`${found.length ? '✗' : '✓'} ${name}`)
    for (const line of found) out(`    ${line}`)
    problems.push(...found)
  }
  step('Haku accepts the release', [])
  step('The built files match the source', [
    ...[...release.files].filter(([path, bytes]) => !existsSync(join(root, path)) || !readFileSync(join(root, path)).equals(bytes)).map(([path]) => `${path} is out of date. Run haku build.`),
    ...(await stale(root, release)).map(path => `${path} is left over from an earlier build. Run haku build.`),
  ])
  if (release.module !== undefined) step('The module starts in the sandbox', await moduleProblems(release))
  if (release.widgets.length) out('  Drawing the widgets at every size. This can take a few minutes.')
  if (release.widgets.length) step('Every widget fits at every size', await fitProblems(root, release))
  if (problems.length) return false
  out(`✓ ${summary(release)} is ready to publish as v${release.manifest.version}`)
  return true
}

async function moduleProblems({ manifest, module }: Release) {
  const { startRunner } = await import('@haku/extension-host/host')
  const { runtimeDeclarationFromManifest } = await import('@haku/extension-host/registry')
  try {
    const runner = await startRunner({ code: module!, runtime: runtimeDeclarationFromManifest(manifest)!, values: {}, household: null })
    runner.stop()
    return []
  } catch (error) { return [error instanceof Error ? error.message : String(error)] }
}

async function fitProblems(root: string, { widgets, registry, sourceOf }: Release) {
  const { FitBrowserError, checkFits, describeProblem, groupFindings } = await import('../widgets/fit/fit.ts')
  try {
    return groupFindings(await checkFits(widgets, registry)).map(problem => {
      const source = sourceOf(problem.key, problem.path)
      return describeProblem(problem, widgets.find(({ key }) => key === problem.key), source?.replace(join(root, '/'), '')).join('\n      ')
    })
  }
  catch (error) {
    if (!(error instanceof FitBrowserError)) throw error
    return [`No browser could start: install Google Chrome, or set HAKU_FIT_BROWSER to a Chromium. (${error.message.split('\n')[0]})`]
  }
}

/** For `haku preview`, in a process of its own: loads the widgets and sends them back. `target` may be one widget file. */
async function describe(target: string, registry?: string) {
  let state: PreviewState
  try {
    if (/\.(json|m?[jt]s)$/.test(target)) {
      const widget = target.endsWith('.json') ? JSON.parse(readFileSync(target, 'utf8')) as WidgetPackage
        : (await import(pathToFileURL(target).href) as { default: WidgetPackage }).default
      state = { widgets: [widget], capabilities: registry ? JSON.parse(readFileSync(registry, 'utf8')) as WidgetRegistry : {}, problems: [] }
    } else {
      const release = await buildRelease(target)
      const { images, files } = await releaseImages(release)
      state = { widgets: [...release.widgets, ...release.complications], problems: [], icons: releaseIconDrawings(release), images, imageFiles: files, capabilities: Object.fromEntries(Object.entries(release.registry).filter(([name]) => !Object.hasOwn(standardRegistry, name))) }
    }
  } catch (error) { state = { widgets: [], capabilities: {}, problems: reasons(error) } }
  process.send!(state, () => process.exit())
}

/** For `haku dev --server`, in a process of its own: packs what the source builds now and sends it back. */
async function bundle(root: string) {
  let result: Bundled
  try {
    const { files, manifest, hints } = await openRelease(root)
    const { id, title, version, repository, runtime } = manifest
    const file = packExtensionFile(files)
    result = { problems: [], bundle: { file, digest: createHash('sha256').update(files.get(manifestPath)!).digest('hex'), id, title, version, repository, runsCode: Boolean(runtime), hints } }
  } catch (error) { result = { problems: reasons(error) } }
  process.send!(result, () => process.exit())
}

/** `haku dev --server`, or undefined when the module should run on this computer. */
function liveArguments(rest: string[]) {
  if (!rest.some(item => item === '--server' || item.startsWith('--server='))) return undefined
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { server: { type: 'string' } } })
  return { root: resolve(positionals[0] ?? '.'), server: values.server! }
}

const reasons = (error: unknown) => error instanceof ExtensionProblem ? error.problems : [error instanceof Error ? error.stack ?? error.message : String(error)]

async function run([command, ...rest]: string[]) {
  if (command === '--version' || command === '-v') return out(sdkVersion)
  if (!command || command === 'help' || command === '--help' || rest.includes('--help')) return out(usage)
  if (command === 'describe' && process.send) return describe(resolve(rest[0]!), rest[1])
  if (command === 'bundle' && process.send) return bundle(resolve(rest[0]!))
  if (command === 'init') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { name: { type: 'string' }, repository: { type: 'string' } } })
    const { init } = await import('../init.ts')
    return init(positionals[0], values, out)
  }
  if (command === 'dev') {
    const live = liveArguments(rest)
    if (live) {
      const { runLive } = await import('./live.ts')
      const stop = new AbortController()
      for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort())
      return runLive(live.root, live.server, out, stop.signal)
    }
    const { runDev } = await import('./dev.ts')
    if (await runDev(rest, out)) process.exitCode = 1
    return
  }
  if (command === 'preview') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { port: { type: 'string', default: '5181' }, registry: { type: 'string' } } })
    const { preview } = await import('./preview.ts')
    await preview(resolve(positionals[0] ?? '.'), Number(values.port), out, values.registry && resolve(values.registry))
    return
  }
  const { positionals } = parseArgs({ args: rest, allowPositionals: true, options: {} })
  const root = resolve(positionals[0] ?? '.')
  if (command === 'check') return out(`✓ ${summary(await check(root))}`)
  if (command === 'build') return build(root)
  if (command === 'pack') return pack(root)
  if (command === 'verify') { if (!await verify(root)) process.exitCode = 1; return }
  throw new ExtensionProblem([`There is no "haku ${command}".\n\n${usage}`])
}

run(process.argv.slice(2)).catch(error => {
  for (const reason of reasons(error)) console.error(`✗ ${reason}`)
  process.exitCode = 1
})
