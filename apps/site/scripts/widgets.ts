import { readFileSync, readdirSync } from 'node:fs'

export type Manifest = { key: string; [field: string]: unknown }
export type Widgets = { widgets: Record<string, Manifest>; capabilities: Record<string, unknown> }

export const site = new URL('../', import.meta.url)
export const repository = new URL('../../', site)
export const json = <T>(file: URL) => JSON.parse(readFileSync(file, 'utf8')) as T

/** The widgets and capabilities in an extension's release folder. */
export function released(release: URL): Widgets {
  const widgets: Widgets['widgets'] = {},
    capabilities: Widgets['capabilities'] = {}
  for (const name of readdirSync(release)) {
    if (name.endsWith('.widget.json')) {
      const manifest = json<Manifest>(new URL(name, release))
      widgets[manifest.key] = manifest
    }
    if (name.endsWith('.capability.json')) {
      const capability = json<Record<string, string> & { contract?: unknown }>(new URL(name, release))
      capabilities[(capability.name ?? capability.key ?? capability.id)!] = capability.contract ?? capability
    }
  }
  return { widgets, capabilities }
}

const source = () =>
  readdirSync(new URL('src/', site))
    .filter(name => /\.tsx?$/.test(name))
    .map(name => readFileSync(new URL('src/' + name, site), 'utf8'))
    .join('\n')
/** Whether the page names a widget: 'lamp' for haku.lamp, '~plex.recent' for satorusaka.plex.recent. */
export function usedBy() {
  const text = source()
  return (key: string) => text.includes(`'${key.replace(/^haku\./, '').replace(/^satorusaka\./, '~')}'`)
}
export { source }
