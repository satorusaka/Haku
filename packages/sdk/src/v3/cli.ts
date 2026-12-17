#!/usr/bin/env node
// Execute only trusted local TypeScript entrypoints. Importers accept JSON data only.
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { v2CapabilityDefinitionSchema } from '@haku/contracts'
import {
  canonicalJson, developmentEnvelope, guidelineHints, isWidget, parseManifest, previewHints, standardRegistry, validateManifest,
  type V3Registry,
} from '@haku/contracts/v3'
import { captureSources, sourceMap } from './sources.ts'
import type { FitChecker } from './fit/fit.ts'

async function loadRegistry(file?: string): Promise<V3Registry> {
  if (!file) return standardRegistry
  const registry = JSON.parse(await readFile(file, 'utf8'))
  if (registry === null || typeof registry !== 'object' || Array.isArray(registry)) throw new Error('Expected a registry object.')
  for (const [name, contract] of Object.entries(registry)) {
    v2CapabilityDefinitionSchema.parse({ ...contract as object, name })
    if (Object.hasOwn(standardRegistry,name) && canonicalJson(standardRegistry[name]) !== canonicalJson(contract)) {
      throw new Error('Cannot replace a standard capability: ' + name)
    }
  }
  return { ...standardRegistry, ...registry }
}

/** The widget's fit findings, one line each, or why the check was skipped. */
async function checkFit(manifest: Parameters<FitChecker['check']>[0], registry: V3Registry): Promise<string[] | { skipped: string }> {
  const { startFitChecker, describeFinding } = await import('./fit/fit.ts')
  let checker: FitChecker
  try { checker = await startFitChecker() }
  catch { return { skipped: 'No Chromium found. Install Google Chrome or set HAKU_FIT_BROWSER to check fit.' } }
  try { return (await checker.check(manifest, registry)).map(describeFinding) }
  finally { await checker.close() }
}

async function run([command = '', entry = '', ...options]: string[]) {
  function option(name: string) {
    const index = options.indexOf(name)
    return index < 0 ? undefined : options[index + 1]
  }
  const output = option('--out')
  if (!entry || !['check','build','preview'].includes(command) || (command === 'build' && !output) ||
    options.some((flag,i) => i % 2 === 0 && (!['--registry','--out','--port'].includes(flag) || !options[i+1]))) {
    throw new Error('Usage: node packages/sdk/src/v3/cli.ts check|build|preview <widget.ts|widget.json> [--registry registry.json] [--out widget.json] [--port 5181]')
  }
  const registry = await loadRegistry(option('--registry'))
  // Preview (doc 30): a local page drawing every layout from the widget's own sample data.
  if (command === 'preview') {
    const { previewServer } = await import('./preview.ts')
    const extension = Object.fromEntries(Object.entries(registry).filter(([name]) => !Object.hasOwn(standardRegistry, name)))
    await previewServer(resolve(entry), Number(option('--port') ?? 5181), extension)
    return
  }
  captureSources()
  async function load() {
    if (entry.endsWith('.json')) {
      if ((await stat(entry)).size > developmentEnvelope.bytes) throw new Error('COST_LIMIT: reduce package bytes.')
      return parseManifest(await readFile(entry,'utf8'),registry)
    }
    const {default: manifest} = await import(pathToFileURL(resolve(entry)).href)
    return {manifest, diagnostics: validateManifest(manifest,registry)}
  }
  const {manifest,diagnostics} = await load()
  const pointers = manifest && !diagnostics.some(d => ['INVALID_JSON','COST_LIMIT'].includes(d.code)) ? sourceMap(manifest) : {}
  if (diagnostics.length || !manifest) {
    console.error(JSON.stringify({diagnostics,pointers}))
    process.exitCode = 1
    return
  }
  // Guideline hints never fail a check or build; they go to stderr so the JSON result on stdout is unchanged.
  // A missing preview is a hint too (doc 30): the host generates one, so it never blocks a build.
  const hints = isWidget(manifest) ? [...guidelineHints(manifest), ...previewHints(manifest)] : []
  if (hints.length) console.error(JSON.stringify({hints}))
  const json = canonicalJson(manifest)
  const sha256 = createHash('sha256').update(json).digest('hex')
  if (command === 'build' && output) {
    if (resolve(output) === resolve(entry)) throw new Error('Choose a different output path.')
    await mkdir(dirname(output),{recursive:true})
    await writeFile(output,json)
    await writeFile(output + '.sha256',sha256 + '\n')
    await writeFile(output + '.map.json',canonicalJson(pointers))
    // Fit is checked here, when the author builds, and never when a household publishes. Findings are warnings on
    // stderr: they never fail the build. Without a Chromium the check is skipped with a note.
    if (isWidget(manifest)) console.error(JSON.stringify({fit: await checkFit(manifest, registry)}))
  }
  console.log(JSON.stringify({key:manifest.key,release:manifest.release,sha256}))
}
run(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
