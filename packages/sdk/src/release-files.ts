// Builds an extension's release in memory from its haku.config.ts, and checks it with the server's own code. Nothing is
// written here: `haku build` writes the files, `haku verify` compares them and the testing kit runs them.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { v2CapabilityRegistry } from '@haku/contracts'
import type { V1ExtensionManifest, V2CapabilityDefinition } from '@haku/contracts'
import { canonicalJson, guidelineHints, isWidget, previewHints, standardRegistry, validateManifest } from '@haku/contracts/widgets'
import type { ComplicationManifest, WidgetManifest, WidgetPackage, WidgetRegistry } from '@haku/contracts/widgets'
import { hakuVersionProblems, oldestHaku } from '@haku/extension-host/haku-version'
import { ExtensionReleaseError, manifestPath, validateExtensionRelease } from '@haku/extension-host/release'
import type { ExtensionConfig } from './extension.ts'
import { IconFolderProblem, readIconFolder } from './icons.ts'
import { ImageFolderProblem, readImageFolder } from './images.ts'
import type { ImageFolder } from './images.ts'
import { runtimeModuleBuildOptions } from './runtime-module.ts'
import { captureSources, sourceMap } from './widgets/sources.ts'
import { sdkVersion } from './version.ts'

export const configNames = ['haku.config.ts', 'haku.config.mts', 'haku.config.mjs', 'haku.config.js']
export const releaseFolder = 'release'
export { manifestPath }

/** Problems with the author's extension, one per line. The command line prints them without a stack trace. */
export class ExtensionProblem extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(problems.join('\n'))
    this.problems = problems
  }
}

export type Release = {
  manifest: V1ExtensionManifest
  widgets: WidgetManifest[]
  complications: ComplicationManifest[]
  capabilities: V2CapabilityDefinition[]
  /** The bundled runtime module, when the extension has one. */
  module?: string
  /** Every file by its path from the repository root, haku-extension.json included. */
  files: Map<string, Buffer>
  registry: WidgetRegistry
  hints: string[]
  /** The author's file and line an element comes from, when the release was built from its source. */
  sourceOf(key: string, path: string): string | undefined
}

const json = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

export function configPath(root: string) {
  return configNames.map(name => join(root, name)).find(path => existsSync(path))
}

export async function loadConfig(root: string): Promise<ExtensionConfig> {
  const path = configPath(root)
  if (!path) throw new ExtensionProblem([`There is no haku.config.ts in ${root}.`])
  captureSources()
  const { default: config } = await import(pathToFileURL(path).href) as { default?: ExtensionConfig }
  if (!config || typeof config !== 'object') throw new ExtensionProblem([`${path} must export defineExtension({ … }) as its default.`])
  return config
}

async function bundleModule(root: string, entry: string) {
  if (!existsSync(resolve(root, entry))) throw new ExtensionProblem([`runtime.module: there is no ${entry}.`])
  const { build } = await import('esbuild')
  try {
    const { outputFiles: [file] } = await build({
      ...runtimeModuleBuildOptions(resolve(root, entry), 'runtime.js'), absWorkingDir: root, write: false, logLevel: 'silent',
    })
    return Buffer.from(file!.contents)
  } catch (error) {
    const { errors } = error as { errors?: { text: string; detail?: unknown; location?: { file: string; line: number; column: number } | null }[] }
    if (!errors) throw error
    throw new ExtensionProblem(errors.map(({ text, detail, location }) =>
      `${location ? `${location.file}:${location.line}:${location.column + 1} ` : ''}${text}${typeof detail === 'string' ? ` ${detail}` : ''}`))
  }
}

/** The author's file and line of an element, or of the nearest one around it that has one. */
function sourceAt(pointers: Record<string, string>, path: string) {
  let at = path
  while (at && !pointers[at]) at = at.slice(0, at.lastIndexOf('/'))
  return pointers[at]?.replace(/^at (?:.*\()?(?:file:\/\/)?(.*?)\)?$/, '$1')
}

/** Widget problems with the line of the author's source they come from. */
function widgetProblems(widget: WidgetPackage, registry: WidgetRegistry) {
  const errors = validateManifest(widget, registry).filter(({ severity }) => severity === 'error')
  if (!errors.length) return []
  const pointers = sourceMap(widget)
  return errors.map(({ code, path, hint }) => {
    const source = sourceAt(pointers, path)
    return `${widget.key} ${path || '/'}: ${hint} (${code})${source ? `\n    ${source}` : ''}`
  })
}

/** Builds and checks a release. Throws `ExtensionProblem` with everything Haku would refuse. */
export async function buildRelease(root: string, given?: ExtensionConfig): Promise<Release> {
  const { widgets = [], complications = [], capabilities = [], settings, apiKey, runtime, iconFile, icons, images, haku, ...about } = given ?? await loadConfig(root)
  const isPackage = (item: unknown): item is WidgetPackage => !!item && typeof item === 'object'
  const misplaced = [
    ...(widgets.every(item => isPackage(item) && isWidget(item)) ? [] : ['widgets: list only widgets made with haku-sdk/widgets. Complications go in complications.']),
    ...(complications.every(item => isPackage(item) && item.kind === 'complication') ? [] : ['complications: list only complications made with defineComplication. Widgets go in widgets.']),
  ]
  if (misplaced.length) throw new ExtensionProblem(misplaced)
  const packages: WidgetPackage[] = [...widgets, ...complications]
  if (!haku) throw new ExtensionProblem([`haku: name the oldest Haku the extension works on, such as haku: '${oldestHaku}'.`])
  const registry: WidgetRegistry = { ...v2CapabilityRegistry(capabilities), ...standardRegistry }
  const problems = packages.flatMap(widget => widgetProblems(widget, registry))
  if (problems.length) throw new ExtensionProblem(problems)

  const files = new Map<string, Buffer>()
  const add = (name: string, bytes: Buffer) => {
    const path = `${releaseFolder}/${name}`
    if (files.has(path)) throw new ExtensionProblem([`Two files would be ${path}: give each widget, complication and capability its own name.`])
    files.set(path, bytes)
    return { path, sha256: digest(bytes) }
  }
  const byName = <T>(items: T[], name: (item: T) => string) => [...items].sort((a, b) => name(a) < name(b) ? -1 : 1)
  const listed = {
    widgets: byName(widgets, widget => widget.key).map(widget => add(`${widget.key}.widget.json`, Buffer.from(canonicalJson(widget)))),
    complications: byName(complications, item => item.key).map(item => add(`${item.key}.complication.json`, Buffer.from(canonicalJson(item)))),
    capabilities: byName(capabilities, capability => capability.name).map(capability => add(`${capability.name}.capability.json`, json(capability))),
  }
  if (iconFile && !existsSync(resolve(root, iconFile))) throw new ExtensionProblem([`iconFile: there is no ${iconFile}.`])
  const module = runtime && await bundleModule(root, runtime.module)
  let iconSet: Buffer | undefined
  if (icons) {
    try { iconSet = json(readIconFolder(root, icons)) }
    catch (error) { throw error instanceof IconFolderProblem ? new ExtensionProblem(error.problems) : error }
  }
  let imageFiles: ImageFolder | undefined
  if (images) {
    try { imageFiles = await readImageFolder(root, images) }
    catch (error) { throw error instanceof ImageFolderProblem ? new ExtensionProblem(error.problems) : error }
  }
  const manifestBytes = json({
    formatVersion: 1, ...about, compatibility: { serverMajor: 1, haku }, sdk: sdkVersion,
    ...(iconFile ? { iconFile: add('icon.png', readFileSync(resolve(root, iconFile))) } : {}),
    ...(iconSet ? { icons: add('icons.json', iconSet) } : {}),
    ...(imageFiles ? { images: Object.fromEntries(Object.entries(imageFiles).map(([name, { file, dark }]) => [name, {
      file: add(`images/${name}.${file.extension}`, file.bytes), ...(dark ? { dark: add(`images/${name}.dark.${dark.extension}`, dark.bytes) } : {}),
    }])) } : {}),
    widgets: listed.widgets, ...(complications.length ? { complications: listed.complications } : {}), ...(capabilities.length ? { capabilities: listed.capabilities } : {}),
    ...(settings?.length || apiKey || runtime?.location
      ? { connection: { ...(runtime?.location ? { household: true } : {}), ...(settings?.length ? { settings } : {}), ...(apiKey ? { apiKey } : {}) } } : {}),
    ...(runtime ? { runtime: { ...runtime, module: add('runtime.js', module!) } } : {}),
  })
  const checked = await checkRelease(manifestBytes, async path => files.get(path)!, about.repository, about.version)
  files.set(manifestPath, manifestBytes)
  const hints = widgets.flatMap(widget => [...guidelineHints(widget), ...previewHints(widget)].map(({ code, path, hint }) => `${widget.key} ${path || '/'}: ${hint} (${code})`))
  // The checked widgets are read back from their files, so the lines come from the author's own objects.
  const pointers = new Map<string, Record<string, string>>()
  const sourceOf = (key: string, path: string) => {
    const widget = packages.find(item => item.key === key)
    if (widget && !pointers.has(key)) pointers.set(key, sourceMap(widget))
    return sourceAt(pointers.get(key) ?? {}, path)
  }
  return { ...checked, files, registry, hints, sourceOf }
}

/** Reads a folder's built release from disk, for extensions without a haku.config.ts. */
export async function readRelease(root: string): Promise<Release> {
  const path = join(root, manifestPath)
  if (!existsSync(path)) throw new ExtensionProblem([`There is no haku.config.ts or ${manifestPath} in ${root}.`])
  const bytes = readFileSync(path)
  const files = new Map([[manifestPath, bytes]])
  let about: { repository?: string; version?: string } | undefined
  try { about = JSON.parse(bytes.toString()) as typeof about } catch { /* the check below says so */ }
  const checked = await checkRelease(bytes, async file => {
    if (!existsSync(join(root, file))) throw new ExtensionProblem([`${manifestPath} lists ${file}, which isn’t there.`])
    const data = readFileSync(join(root, file))
    files.set(file, data)
    return data
  }, String(about?.repository), String(about?.version))
  return { ...checked, files, registry: { ...v2CapabilityRegistry(checked.capabilities), ...standardRegistry }, hints: [], sourceOf: () => undefined }
}

/** Builds from haku.config.ts when there is one, or reads the built release. */
export const openRelease = (root: string) => configPath(root) ? buildRelease(root) : readRelease(root)

const refusals: Record<string, string> = {
  INVALID_EXTENSION_MANIFEST: `${manifestPath} is not valid: an extension needs at least one widget, complication, capability or module, and an id that doesn’t start with haku.`,
  INCOMPATIBLE_EXTENSION: `${manifestPath} is for another Haku server version.`,
  EXTENSION_SOURCE_MISMATCH: `${manifestPath} needs a repository and a version.`,
}

/** The server's own release check, with its reasons as lines. */
async function checkRelease(bytes: Buffer, read: (path: string) => Promise<Buffer>, repository: string, version: string) {
  try {
    const { manifest, widgets, complications, capabilities, runtimeModule } = await validateExtensionRelease(bytes, repository, version, read)
    const problems = hakuVersionProblems({ manifest, widgets, capabilities })
    if (problems.length) throw new ExtensionProblem(problems)
    return { manifest, widgets, complications, capabilities, module: runtimeModule }
  } catch (error) {
    if (!(error instanceof ExtensionReleaseError)) throw error
    if (error.artifact) throw new ExtensionProblem([`${error.artifact.path} doesn’t match its sha256 in ${manifestPath}. Haku would refuse this release: build it again.`])
    throw new ExtensionProblem(error.issues?.map(({ path, message }) => `${path.replace(/^\//, '').replace(`${manifestPath}/`, '').replace(/^connection\//, '')}: ${message}`)
      ?? [refusals[error.code] ?? error.code])
  }
}
