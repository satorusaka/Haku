// Saves the extensions of both catalogs as they are now, with their widgets and logos, so building the site needs only
// this repository. The live site reads newer releases by itself; run this now and then, and when the home page names a
// widget that isn't saved yet:
//   npm run save-catalog --workspace @haku/site
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { describeExtension, type Group } from '../src/extension-entry.ts'
import { entriesOf } from '../worker/index.ts'
import { site, widgetsIn } from './widgets.ts'

async function read(path: string, digest?: string) {
  const response = await fetch('https://raw.githubusercontent.com/' + path)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (digest && createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error(path + ' isn’t the file the catalog names')
  return bytes
}
const parse = (bytes: Buffer) => JSON.parse(bytes.toString('utf8'))

const folder = new URL('src/catalog/', site),
  saved: string[] = []
mkdirSync(folder, { recursive: true })
for (const [group, file] of [
  ['Official', 'haku-extension-catalog/main/haku-catalog.json'],
  ['Community', 'haku-community-catalog/main/haku-community.json'],
] as [Group, string][])
  for (const entry of entriesOf(parse(await read('satorusaka/' + file)))) {
    const at = `${entry.repository}/${entry.commit}/`,
      manifest = parse(await read(at + 'haku-extension.json', entry.manifestDigest)),
      extension = describeExtension(manifest, group, entry)
    const files = await Promise.all(
      [...manifest.widgets, ...(manifest.capabilities ?? [])].map(async ({ path, sha256 }) => parse(await read(at + path, sha256))),
    )
    if (manifest.iconFile)
      writeFileSync(new URL('public' + extension.logo, site), await read(at + manifest.iconFile.path, manifest.iconFile.sha256))
    // A line for each widget and capability, so a new release changes only some of them.
    const lines = (values: object) =>
      Object.entries(values)
        .map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
        .join(',\n')
    const { widgets, capabilities } = widgetsIn(files)
    writeFileSync(
      new URL(extension.slug + '.json', folder),
      `{\n  "extension": ${JSON.stringify(extension)},\n  "widgets": {\n${lines(widgets)}\n  },\n  "capabilities": {\n${lines(capabilities)}\n  }\n}\n`,
    )
    saved.push(extension.slug + '.json')
    console.log(`${extension.title} ${extension.version}`)
  }
for (const name of readdirSync(folder)) if (!saved.includes(name)) rmSync(new URL(name, folder))
