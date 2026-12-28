import { readFileSync, readdirSync } from 'node:fs'

export type Manifest = { key: string; [field: string]: unknown }
export type Widgets = { widgets: Record<string, Manifest>; capabilities: Record<string, unknown> }

export const site = new URL('../', import.meta.url)
export const repository = new URL('../../', site)
export const json = <T>(file: URL) => JSON.parse(readFileSync(file, 'utf8')) as T

/** What a release's widget and capability files hold together. */
export function widgetsIn(files: Record<string, any>[]): Widgets {
  const found: Widgets = { widgets: {}, capabilities: {} }
  for (const file of files) {
    if (file.key && file.layouts) found.widgets[file.key] = file as Manifest
    else found.capabilities[file.name ?? file.key ?? file.id] = file.contract ?? file
  }
  return found
}
/** The widgets and capabilities in an extension's release folder. */
export const released = (release: URL) =>
  widgetsIn(
    readdirSync(release)
      .filter(name => /\.(widget|capability)\.json$/.test(name))
      .map(name => json(new URL(name, release))),
  )

/** These name widgets the home page doesn't show. */
const others = ['gallery.tsx', 'widgets-page.tsx', 'extensions-page.tsx', 'extension-lists.ts']
/** The home page's source, which names the widgets it shows. */
export const source = () =>
  readdirSync(new URL('src/', site))
    .filter(name => /\.tsx?$/.test(name) && !others.includes(name))
    .map(name => readFileSync(new URL('src/' + name, site), 'utf8'))
    .join('\n')
/** Whether the home page names a widget: 'lamp' for haku.lamp, '~plex.recent' for satorusaka.plex.recent. */
export function usedBy() {
  const text = source()
  return (key: string) => text.includes(`'${key.replace(/^haku\./, '').replace(/^satorusaka\./, '~')}'`)
}
