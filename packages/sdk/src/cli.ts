#!/usr/bin/env node
// haku-widget: check, build and preview widget packages written with @haku/sdk.
//   haku-widget check <entry.ts> [--capabilities a.capability.json,other-extension/haku-extension.json]
//   haku-widget build <entry.ts> [--out dir] [--capabilities ...]
//   haku-widget preview <entry.ts> [--port 5180] [--capabilities ...]
// The entry's own capabilities come from defineCapability; --capabilities names those it depends on.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { v1ExtensionManifestSchema, v2CapabilityDefinitionSchema, v2CapabilityRegistry, v2WidgetPackageMaxBytes, type V2CapabilityDefinition } from '@haku/contracts'
import { isDefinedCapability, validate, type DefinedWidget, type V2CapabilityRegistry } from './index.ts'

function option(args: string[], name: string) {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}

function isDefined(value: unknown): value is DefinedWidget {
  return typeof value === 'object' && value !== null && 'package' in value && typeof (value as DefinedWidget).package === 'object'
}

export type EntryContents = { widgets: DefinedWidget[]; capabilities: V2CapabilityDefinition[] }

/**
 * An entry module's widgets and its own capabilities. The default export is one widget or a record of widgets and
 * `defineCapability` results; capabilities given to a widget's inputs count as the entry's own too.
 */
export async function loadEntry(entry: string): Promise<EntryContents> {
  const module = await import(pathToFileURL(resolve(entry)).href) as { default?: unknown }
  const value = module.default
  const values = isDefined(value) ? [value] : value && typeof value === 'object' ? Object.values(value) : []
  const widgets = values.filter(isDefined)
  if (!widgets.length) throw new Error(`${entry} must export default a defineWidget(...) result, or a record of them.`)
  const capabilities = new Map<string, V2CapabilityDefinition>()
  for (const definition of [...values.filter(isDefinedCapability).map(item => item.definition), ...widgets.flatMap(widget => widget.capabilities ?? [])]) {
    const known = capabilities.get(definition.name)
    if (known && JSON.stringify(known) !== JSON.stringify(definition)) throw new Error(`${entry} defines ${definition.name} twice, differently.`)
    capabilities.set(definition.name, definition)
  }
  return { widgets, capabilities: [...capabilities.values()] }
}

type Problem = { file: string; path: string; message: string }

/**
 * Reads the capabilities a widget depends on: capability files, or another extension's `haku-extension.json`,
 * whose listed capability files are read from beside it.
 */
export async function readCapabilityFiles(files: string[]): Promise<{ definitions: V2CapabilityDefinition[]; problems: Problem[] }> {
  const definitions: V2CapabilityDefinition[] = []
  const problems: Problem[] = []
  for (const file of files) {
    const json = JSON.parse(await readFile(file, 'utf8')) as unknown
    if (basename(file) === 'haku-extension.json') {
      const manifest = v1ExtensionManifestSchema.safeParse(json)
      if (!manifest.success) {
        problems.push(...manifest.error.issues.map(issue => ({ file, path: issue.path.join('.') || '(manifest)', message: issue.message })))
        continue
      }
      const listed = await readCapabilityFiles((manifest.data.capabilities ?? []).map(item => resolve(dirname(file), item.path)))
      definitions.push(...listed.definitions)
      problems.push(...listed.problems)
      continue
    }
    const result = v2CapabilityDefinitionSchema.safeParse(json)
    if (result.success) definitions.push(result.data)
    else problems.push(...result.error.issues.map(issue => ({ file, path: issue.path.join('.') || '(capability)', message: issue.message })))
  }
  return { definitions, problems }
}

function report(problems: Problem[]) {
  for (const file of new Set(problems.map(problem => problem.file))) {
    console.error(`✖ ${file}`)
    for (const problem of problems.filter(item => item.file === file)) console.error(`  ${problem.path}: ${problem.message}`)
  }
}

async function main(argv: string[]) {
  const [command, entry, ...rest] = argv
  if (!command || !entry || !['check', 'build', 'preview'].includes(command)) {
    console.error('Usage: haku-widget <check|build|preview> <entry.ts> [--out dir] [--capabilities a.capability.json,other/haku-extension.json] [--port n]')
    return 2
  }
  const files = option(rest, '--capabilities')?.split(',').filter(Boolean) ?? []
  const dependencies = await readCapabilityFiles(files)
  if (dependencies.problems.length) {
    report(dependencies.problems)
    return 1
  }
  if (command === 'preview') {
    const { preview } = await import('./preview.ts')
    await preview(resolve(entry), Number(option(rest, '--port') ?? 5180), dependencies.definitions)
    return undefined
  }
  const { widgets, capabilities: own } = await loadEntry(entry)
  const ownProblems = own.flatMap(definition => {
    const result = v2CapabilityDefinitionSchema.safeParse(definition)
    return result.success ? [] : result.error.issues.map(issue => ({ file: definition.name, path: issue.path.join('.') || '(capability)', message: issue.message }))
  })
  if (ownProblems.length) {
    report(ownProblems)
    return 1
  }
  let capabilities: V2CapabilityRegistry
  try {
    // A dependency's file may repeat one of the entry's own capabilities only if it matches.
    const ownNames = new Map(own.map(definition => [definition.name, JSON.stringify(definition)]))
    const others = dependencies.definitions.filter(definition => {
      const known = ownNames.get(definition.name)
      if (known !== undefined && known !== JSON.stringify(definition)) throw new Error(`${definition.name} differs from the capability file that defines it.`)
      return known === undefined
    })
    capabilities = v2CapabilityRegistry([...own, ...others])
  } catch (error) {
    console.error(`✖ ${error instanceof Error ? error.message : error}`)
    return 1
  }
  const out = resolve(option(rest, '--out') ?? 'dist')
  let failed = false
  for (const definition of own) {
    console.log(`✔ ${definition.name} (${Object.keys(definition.actions).join(', ') || 'no actions'})`)
    if (command === 'build') {
      await mkdir(out, { recursive: true })
      await writeFile(resolve(out, `${definition.name}.capability.json`), JSON.stringify(definition, null, 2) + '\n')
    }
  }
  for (const { package: pkg } of widgets) {
    const issues = validate(pkg, capabilities)
    const json = JSON.stringify(pkg, null, 2) + '\n'
    if (Buffer.byteLength(json) > v2WidgetPackageMaxBytes) issues.push({ path: '', message: `The package is ${Buffer.byteLength(json)} bytes; the limit is ${v2WidgetPackageMaxBytes}.` })
    if (issues.length) {
      failed = true
      console.error(`✖ ${pkg.key}`)
      for (const issue of issues) console.error(`  ${issue.path || '(package)'}: ${issue.message}`)
      continue
    }
    console.log(`✔ ${pkg.key} ${pkg.release} (${pkg.layouts.map(layout => layout.footprint).join(', ')})`)
    if (command === 'build') {
      await mkdir(out, { recursive: true })
      await writeFile(resolve(out, `${pkg.key}.widget.json`), json)
    }
  }
  return failed ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then(code => { if (code !== undefined) process.exitCode = code }, error => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
