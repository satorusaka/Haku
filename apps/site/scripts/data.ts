// Collects what the pages draw. src/generated has what goes into the pages' own code: the widgets the home page names, all
// of Haku's own, and the list of extensions. public/catalog has each extension's widgets, loaded when they are near.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { readIconCatalog } from '@haku/contracts/icon-catalog'
import { caption, gauge, input, preview, stack, value, widget } from 'haku-sdk/widgets'
import { describeExtension, type Extension } from '../src/extension-entry.ts'
import { fills } from '../src/extension-lists.ts'
import { json, released, repository, site, source, usedBy, type Manifest, type Widgets } from './widgets.ts'

const catalog = readIconCatalog().icons as Record<string, unknown>,
  renderer = readFileSync(new URL('packages/renderer-react/src/widgets/index.tsx', repository), 'utf8')
const pick = <T>(from: Record<string, T>, wanted: (key: string) => boolean) =>
  Object.fromEntries(Object.entries(from).filter(([key]) => wanted(key)))
/** Any word in the text that is also an icon's name. A few extra icons cost less than a missing one. */
function iconsIn(text: string) {
  const words = new Set(text.match(/[a-z0-9_]+/g))
  return Object.fromEntries(Object.entries(catalog).filter(([name]) => words.has(name)))
}
/** The renderer's own, which every page has. */
const shared = iconsIn(renderer)
const extraIn = (text: string) => pick(iconsIn(text), name => !(name in shared))
/** The capabilities these widgets name, of those that extensions add. */
function capabilitiesOf(widgets: Record<string, Manifest>) {
  const named = new Set(Object.values(widgets).flatMap(widget => Object.values(widget.inputs as object).map(({ capability }) => capability)))
  return pick(all.capabilities, key => named.has(key))
}

const all: Widgets = { widgets: {}, capabilities: {} },
  extensions: Extension[] = [],
  files: Record<string, object> = {}
const add = ({ widgets, capabilities }: Widgets) => {
  Object.assign(all.widgets, widgets)
  Object.assign(all.capabilities, capabilities)
}
for (const manifest of json<Manifest[]>(new URL('apps/server/src/v1/modules/widgets/builtins.json', repository)))
  all.widgets[manifest.key] = manifest

const logos = new URL('public/logos/', site),
  folder = new URL('extensions/', repository)
for (const name of readdirSync(folder)) {
  const manifest = json<any>(new URL(`${name}/haku-extension.json`, folder)),
    release = released(new URL(`${name}/release/`, folder)),
    extension = describeExtension(manifest, 'Built in')
  add(release)
  extensions.push(extension)
  if (manifest.iconFile) cpSync(new URL(`${name}/${manifest.iconFile.path}`, folder), new URL(extension.slug + '.png', logos))
  // Those without widgets of their own show Haku's.
  const own = fills[extension.slug]
  files[extension.slug] = own
    ? { widgets: Object.fromEntries(own.map(w => ['haku.' + w, all.widgets['haku.' + w]])), capabilities: {} }
    : release
}
for (const name of readdirSync(new URL('src/catalog/', site))) {
  const { extension, ...release } = json<Widgets & { extension: Extension }>(new URL('src/catalog/' + name, site))
  add(release)
  extensions.push(extension)
  files[extension.slug] = release
}
for (const { slug, logo } of extensions)
  if (logo && !existsSync(new URL('public' + logo, site))) throw new Error(`${slug} has no logo: run save-catalog`)

// The Full Page Weather's complications are made from these two.
const complications = ['haku.sunset', 'haku.outside-temperature'],
  used = usedBy(),
  home = pick(all.widgets, key => used(key) || complications.includes(key))

// The example in "Write your own extension", compiled with the SDK. Keep it in step with the code on the page.
const sensor = input('sensor', 'sensor.number.v1'),
  reading = sensor.field('value')
home['demo.humidity'] = JSON.parse(
  JSON.stringify(
    preview(
      widget('demo.humidity', '1.0.0', 'Humidity', [sensor], {
        '2x2': stack(
          { axis: 'vertical', align: 'stretch', gap: 6, fill: true },
          caption('Humidity'),
          gauge(reading, { in: [0, 100], style: 'arc', center: { digits: 0 } }),
        ),
        '4x1': stack(
          { axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
          stack(
            { axis: 'horizontal', align: 'baseline', justify: 'between' },
            caption('Humidity'),
            value(reading, { unit: '%', digits: 0 }),
          ),
          gauge(reading, { in: [0, 100], style: 'ticks', count: 48 }),
        ),
      }),
      { at: '2026-12-12T10:09:30', zone: 'Asia/Singapore', reports: { sensor: { value: 58, unit: '%', digits: 0 } } },
    ),
  ),
)
const builtins = pick(all.widgets, key => key.startsWith('haku.') && all.widgets[key]!.kind === 'widget')

const generated = new URL('src/generated/', site),
  served = new URL('public/catalog/', site)
for (const directory of [generated, served]) {
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true })
}
const write = (directory: URL, name: string, data: unknown) => writeFileSync(new URL(name, directory), JSON.stringify(data))
/** Widgets with what drawing them takes. */
const withAll = (widgets: Record<string, Manifest>, text = '') => ({
  widgets,
  capabilities: capabilitiesOf(widgets),
  icons: extraIn(JSON.stringify(widgets) + text),
})
write(generated, 'icons.json', shared)
write(generated, 'home.json', withAll(home, source()))
write(generated, 'builtins.json', withAll(builtins))
write(generated, 'extensions.json', extensions)
const [version] = /(?<=^## )\d+\.\d+\.\d+/m.exec(readFileSync(new URL('CHANGELOG.md', repository), 'utf8'))!
write(generated, 'site.json', { version })
write(served, 'index.json', extensions)
for (const [slug, data] of Object.entries(files)) write(served, slug + '.json', { ...data, icons: extraIn(JSON.stringify(data)) })
// Every icon, a line each and sorted, for the Worker to find the ones a newer release names.
writeFileSync(
  new URL('icons.txt', served),
  Object.keys(catalog)
    .sort()
    .map(name => `${name} ${JSON.stringify(catalog[name])}\n`)
    .join(''),
)
console.log(`${Object.keys(home).length} widgets on the home page, ${Object.keys(builtins).length} of Haku's own, ${extensions.length} extensions`)
