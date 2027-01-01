// Turns an extension's SVG files into its icons.json (doc 34, HAK-336). Haku never stores or sends SVG markup: an icon
// is path data on Material's 24 × 24 grid, filled with the widget's colour. This file does the converting for authors,
// with svgo and svgpath; the server only checks the result.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { extensionIconSetSchema, iconDrawingOf, localIconNamePattern, pathDataIssue } from '@haku/contracts'
import type { ExtensionIconSet } from '@haku/contracts'
import svgpath from 'svgpath'
import { optimize } from 'svgo'

/** Labels and search words for the icons in a folder, in its optional `icons.json`, by icon name. */
type IconNotes = Record<string, { label?: string; keywords?: string[] }>

const refused: Record<string, string> = {
  image: 'a bitmap image', text: 'text', tspan: 'text', use: 'a <use> copy', mask: 'a mask', clipPath: 'a clip path',
  linearGradient: 'a gradient', radialGradient: 'a gradient', pattern: 'a pattern', filter: 'a filter', style: 'a <style> sheet',
  script: 'a script', foreignObject: 'embedded HTML', symbol: 'a symbol', marker: 'a marker', switch: 'a <switch>',
}
const container = new Set(['svg', 'g', 'defs'])
const ignored = new Set(['title', 'desc', 'metadata'])

// Shapes svgo leaves as they are, such as a rectangle with rounded corners.
const shapes = new Set(['rect', 'circle', 'ellipse', 'polygon'])
function shapePath(name: string, attributes: Record<string, string>) {
  const number = (key: string, fallback = 0) => { const value = parseFloat(attributes[key] ?? ''); return Number.isFinite(value) ? value : fallback }
  if (name === 'polygon') return `M${(attributes.points ?? '').trim()}Z`
  if (name === 'rect') {
    const [x, y, w, h] = [number('x'), number('y'), number('width'), number('height')]
    const rx = Math.min(number('rx', number('ry')), w / 2), ry = Math.min(number('ry', rx), h / 2)
    if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`
    return `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w - 2 * rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${-(h - 2 * ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`
  }
  const [cx, cy] = [number('cx'), number('cy')]
  const [rx, ry] = name === 'circle' ? [number('r'), number('r')] : [number('rx'), number('ry')]
  return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`
}

const attributesOf = (text: string) =>
  Object.fromEntries([...text.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(match => [match[1]!, match[2] ?? match[3] ?? '']))

/**
 * The path data of one SVG file, moved onto a 24 × 24 grid. Throws a line for the author when it uses anything an icon
 * can't: a stroke, several colours, opacity, gradients, text, images and the like. Its colour is the widget's.
 */
export function svgIconPaths(svg: string, file: string): string[] {
  let optimized: string
  try {
    optimized = optimize(svg, {
      multipass: true,
      plugins: [
        'convertStyleToAttrs',
        { name: 'preset-default', params: { overrides: {
          mergePaths: false, convertShapeToPath: { convertArcs: true },
          convertPathData: { applyTransforms: true, floatPrecision: 3 },
        } } },
      ],
    }).data
  } catch (error) {
    throw new Error(`${file}: this isn't a readable SVG (${(error as Error).message.split('\n')[0]}).`)
  }
  const problem = (what: string) => new Error(`${file}: ${what}`)
  const root = /<svg\b([^>]*)>/.exec(optimized)
  if (!root) throw problem('this has no <svg> element.')
  const rootAttributes = attributesOf(root[1]!)
  const box = (rootAttributes.viewBox ?? `0 0 ${parseFloat(rootAttributes.width ?? '') || 24} ${parseFloat(rootAttributes.height ?? '') || 24}`)
    .trim().split(/[\s,]+/).map(Number)
  const [minX, minY, width, height] = box as [number, number, number, number]
  if (box.length !== 4 || box.some(value => !Number.isFinite(value)) || width <= 0 || Math.abs(width - height) > 1e-6) {
    throw problem('give the SVG a square viewBox, such as 0 0 24 24.')
  }
  const scale = 24 / width

  const paths: string[] = []
  const transforms: string[] = []
  // Fills a group passes to its paths: only whether they draw at all matters.
  const fills: (string | undefined)[] = [rootAttributes.fill]
  const stack: string[] = []
  for (const match of optimized.matchAll(/<(\/?)([\w:-]+)([^>]*?)(\/?)>/g)) {
    const [, closing, name, rest, selfClosing] = match as unknown as [string, string, string, string, string]
    if (closing) {
      if (stack.pop() === 'g') { transforms.pop(); fills.pop() }
      continue
    }
    if (ignored.has(name)) { if (!selfClosing) stack.push(name); continue }
    if (refused[name]) throw problem(`an icon is one shape filled with one colour; this uses ${refused[name]}. Flatten it into a path first.`)
    if (!container.has(name) && name !== 'path' && !shapes.has(name)) throw problem(`<${name}> can't be part of an icon. Turn it into a path first.`)
    const attributes = attributesOf(rest)
    if (shapes.has(name)) attributes.d = shapePath(name, attributes)
    const stroke = attributes.stroke
    if (stroke !== undefined && stroke !== 'none') {
      throw problem('strokes can\'t be part of an icon. Outline the stroke first (in Figma: Outline stroke), so it becomes a filled shape.')
    }
    for (const key of ['opacity', 'fill-opacity']) {
      if (attributes[key] !== undefined && Number(attributes[key]) !== 1) throw problem(`an icon has one solid colour; this has ${key}="${attributes[key]}". The widget dims icons itself.`)
    }
    if (attributes.fill?.startsWith('url(')) throw problem('an icon has one solid colour; this fills with a gradient or pattern.')
    if (attributes['fill-rule'] === 'evenodd') throw problem('this path uses fill-rule="evenodd". Icons fill by the nonzero rule, as Material Symbols do: reverse the inner path\'s direction, or export it again as a flattened shape.')
    if (attributes.mask || attributes['clip-path'] || attributes.filter) throw problem('an icon can\'t use masks, clip paths or filters. Flatten them into the shape first.')
    if (name === 'g') {
      if (selfClosing) continue
      transforms.push(attributes.transform ?? '')
      fills.push(attributes.fill ?? fills.at(-1))
      stack.push('g')
      continue
    }
    if (name !== 'path' && !shapes.has(name)) { if (!selfClosing) stack.push(name); continue }
    if (!selfClosing) stack.push(name)
    if ((attributes.fill ?? fills.at(-1)) === 'none' || !attributes.d) continue
    let shape = svgpath(attributes.d)
    for (const transform of [attributes.transform ?? '', ...[...transforms].reverse()]) if (transform) shape = shape.transform(transform)
    const data = shape.translate(-minX, -minY).scale(scale).round(2).toString()
    const issue = pathDataIssue(data)
    if (issue) throw problem(`after moving it onto the 24 × 24 grid: ${issue}`)
    paths.push(data)
  }
  if (!paths.length) throw problem('there is nothing filled to draw.')
  return paths
}

/** The label Studio shows for an icon without one: `bus_double_deck` becomes "Bus double deck". */
const labelOf = (name: string) => (name[0]!.toUpperCase() + name.slice(1)).replace(/_/g, ' ')

/**
 * Reads a folder of icons: `<name>.svg` for each, `<name>.fill.svg` for its filled version when it has one, and an
 * optional `icons.json` with labels and search words. Throws every problem at once, a line each.
 */
export function readIconFolder(root: string, folder: string): ExtensionIconSet {
  const at = resolve(root, folder)
  if (!existsSync(at) || !statSync(at).isDirectory()) throw new IconFolderProblem([`icons: there is no folder ${folder}.`])
  const problems: string[] = []
  let notes: IconNotes = {}
  const notesFile = join(at, 'icons.json')
  if (existsSync(notesFile)) {
    try { notes = JSON.parse(readFileSync(notesFile, 'utf8')) as IconNotes }
    catch { problems.push(`${folder}/icons.json: this isn't valid JSON.`) }
  }
  const files = readdirSync(at).filter(file => file.endsWith('.svg')).sort()
  const names = files.filter(file => !file.endsWith('.fill.svg')).map(file => file.slice(0, -'.svg'.length))
  for (const file of files) {
    const name = file.replace(/(\.fill)?\.svg$/, '')
    if (!localIconNamePattern.test(name)) problems.push(`${folder}/${file}: name icons in lower case with digits and underscores, such as bus_double_deck.svg.`)
    else if (file.endsWith('.fill.svg') && !names.includes(name)) problems.push(`${folder}/${file}: there is no ${name}.svg for this filled version.`)
  }
  for (const name of Object.keys(notes)) if (!names.includes(name)) problems.push(`${folder}/icons.json: there is no ${name}.svg for "${name}".`)
  const icons: ExtensionIconSet['icons'] = {}
  for (const name of names.filter(item => localIconNamePattern.test(item))) {
    const drawing = (file: string) => {
      try { return svgIconPaths(readFileSync(join(at, file), 'utf8'), `${folder}/${file}`) }
      catch (error) { problems.push((error as Error).message); return undefined }
    }
    const regular = drawing(`${name}.svg`)
    const fill = existsSync(join(at, `${name}.fill.svg`)) ? drawing(`${name}.fill.svg`) : undefined
    const { label = labelOf(name), keywords } = notes[name] ?? {}
    if (regular) icons[name] = { label, ...(keywords?.length ? { keywords } : {}), regular, ...(fill ? { fill } : {}) }
  }
  if (!names.length) problems.push(`icons: ${folder} has no .svg files.`)
  if (problems.length) throw new IconFolderProblem(problems)
  const set = { formatVersion: 1 as const, icons }
  const checked = extensionIconSetSchema.safeParse(set)
  if (!checked.success) {
    throw new IconFolderProblem(checked.error.issues.map(issue => `${folder}/${issue.path.slice(1, 2).join('') || 'icons.json'}: ${issue.message}`))
  }
  return checked.data
}

export class IconFolderProblem extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(problems.join('\n'))
    this.problems = problems
  }
}

/** The drawings of a built release's own icons by their full names, `<extension id>:<name>`, for previews. */
export function releaseIconDrawings(release: { manifest: { id: string; icons?: { path: string } }; files: Map<string, Buffer> }) {
  const file = release.manifest.icons && release.files.get(release.manifest.icons.path)
  if (!file) return {}
  const { icons } = JSON.parse(file.toString()) as ExtensionIconSet
  return Object.fromEntries(Object.entries(icons).map(([name, icon]) => [`${release.manifest.id}:${name}`, iconDrawingOf(icon)]))
}
