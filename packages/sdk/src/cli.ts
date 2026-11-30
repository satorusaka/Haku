#!/usr/bin/env node
// haku-widget: check, build and preview widget packages written with @haku/sdk.
//   haku-widget check <entry.ts> [--capabilities a.capability.json,b.capability.json]
//   haku-widget build <entry.ts> [--out dir] [--capabilities a.capability.json,...]
//   haku-widget preview <entry.ts> [--port 5180]
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { v2CapabilityDefinitionSchema, v2CapabilityRegistry, v2WidgetPackageMaxBytes, type V2CapabilityDefinition } from '@haku/contracts'
import { validate, type DefinedWidget, type V2CapabilityRegistry } from './index.ts'

function option(args: string[], name: string) {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}

function isDefined(value: unknown): value is DefinedWidget {
  return typeof value === 'object' && value !== null && 'package' in value && typeof (value as DefinedWidget).package === 'object'
}

/** An entry module's widgets: a default export that is one widget, or a record of them. */
export async function loadWidgets(entry: string): Promise<DefinedWidget[]> {
  const module = await import(pathToFileURL(resolve(entry)).href) as { default?: unknown }
  const value = module.default
  if (isDefined(value)) return [value]
  if (value && typeof value === 'object') return Object.values(value).filter(isDefined)
  throw new Error(`${entry} must export default a defineWidget(...) result, or a record of them.`)
}

async function main(argv: string[]) {
  const [command, entry, ...rest] = argv
  if (!command || !entry || !['check', 'build', 'preview'].includes(command)) {
    console.error('Usage: haku-widget <check|build|preview> <entry.ts> [--out dir] [--capabilities a.capability.json,...] [--port n]')
    return 2
  }
  if (command === 'preview') {
    const { preview } = await import('./preview.ts')
    await preview(resolve(entry), Number(option(rest, '--port') ?? 5180))
    return undefined
  }
  const capsPath = option(rest, '--capabilities')
  let capabilities: V2CapabilityRegistry = {}
  if (capsPath) {
    const definitions: V2CapabilityDefinition[] = []
    for (const file of capsPath.split(',')) {
      const result = v2CapabilityDefinitionSchema.safeParse(JSON.parse(await readFile(file, 'utf8')))
      if (!result.success) {
        console.error(`✖ ${file}`)
        for (const issue of result.error.issues) console.error(`  ${issue.path.join('.') || '(capability)'}: ${issue.message}`)
        return 1
      }
      definitions.push(result.data)
    }
    capabilities = v2CapabilityRegistry(definitions)
  }
  const widgets = await loadWidgets(entry)
  let failed = false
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
      const out = resolve(option(rest, '--out') ?? 'dist')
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
