// Saves the widgets the page shows from extensions with a repository of their own, so building the site needs only this one.
// Run it after an extension's widgets change, or when the page names a new one, with every extension's folder:
//   node scripts/save-extension-widgets.ts ../../../haku-plex ../../../haku-beszel …
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { released, site, usedBy, type Widgets } from './widgets.ts'

const folders = process.argv.slice(2),
  used = usedBy(),
  saved: Widgets = { widgets: {}, capabilities: {} }
if (!folders.length) throw new Error('Name the folders of the extensions')
for (const folder of folders) {
  const { widgets, capabilities } = released(pathToFileURL(resolve(folder, 'release') + '/'))
  const shown = Object.entries(widgets).filter(([key]) => used(key))
  if (!shown.length) continue
  Object.assign(saved.widgets, Object.fromEntries(shown))
  Object.assign(saved.capabilities, capabilities)
}
const sorted = (values: Record<string, unknown>) =>
  Object.keys(values)
    .sort()
    .map(key => `    ${JSON.stringify(key)}: ${JSON.stringify(values[key])}`)
    .join(',\n')
writeFileSync(
  new URL('src/extension-widgets.json', site),
  `{\n  "widgets": {\n${sorted(saved.widgets)}\n  },\n  "capabilities": {\n${sorted(saved.capabilities)}\n  }\n}\n`,
)
console.log(`Saved ${Object.keys(saved.widgets).length} widgets`)
