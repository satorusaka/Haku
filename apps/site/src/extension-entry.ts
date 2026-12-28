// What the site knows about an extension: made from its manifest by the build, and by the Worker for newer releases.
export type Group = 'Built in' | 'Official' | 'Community'
export type Extension = {
  /** Its address on the site: `plex` for satorusaka.plex, and the whole id for other people's. */
  slug: string
  group: Group
  title: string
  description: string
  version: string
  /** The oldest Haku it runs on. */
  haku: string
  repository: string
  /** The commit the catalog names. Extensions that come with Haku have none. */
  commit?: string
  author?: string
  logo: string | null
  /** How many widgets it has. */
  widgets: number
  /** The settings to fill in when connecting it. */
  needs: string[]
  /** What it can connect to, and why. */
  reaches: [host: string, purpose: string][]
}
/** A line of one of the two catalogs. */
export type CatalogEntry = { repository: string; version: string; commit: string; manifestDigest: string; author?: string }

const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 400) : '')
const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])

export const slugOf = (id: string) => id.replace(/^(haku|satorusaka)\./, '')

export function describeExtension(manifest: any, group: Group, listed?: CatalogEntry): Extension {
  const id = text(manifest?.id)
  if (!/^[a-z0-9]+([.-][a-z0-9]+)+$/.test(id) || !text(manifest.title) || !text(manifest.version)) throw new Error('Not an extension’s manifest')
  // Only an extension of Haku's own catalog, or one from the same owner, can have a short address.
  if (group === 'Community' && listed && id.startsWith('haku.')) throw new Error(id + ' belongs to Haku')
  if (id.startsWith('satorusaka.') && listed && !listed.repository.startsWith('satorusaka/')) throw new Error(id + ' belongs to satorusaka')
  const slug = slugOf(id)
  return {
    slug,
    group,
    title: text(manifest.title),
    description: text(manifest.description),
    version: text(manifest.version),
    haku: text(manifest.compatibility?.haku) || '0.1.0',
    repository: listed?.repository ?? text(manifest.repository),
    ...(listed ? { commit: listed.commit } : {}),
    ...(listed?.author ? { author: listed.author } : {}),
    logo: manifest.iconFile ? `/logos/${slug}.png` : null,
    widgets: list(manifest.widgets).length,
    needs: list(manifest.connection?.settings)
      .filter(setting => setting.required !== false)
      .map(setting => text(setting.label)),
    reaches: [
      ...list(manifest.runtime?.local).map((local): [string, string] => ['Your server', text(local.purpose)]),
      ...list(manifest.runtime?.network).map((network): [string, string] => [text(network.host), text(network.purpose)]),
    ],
  }
}

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
/** A page made from one of the templates, widget.html and extension.html. */
export function fill(template: string, { title, description, path, data }: { title: string; description: string; path: string; data: unknown }) {
  const parts: Record<string, string> = {
    title: escaped(title),
    description: escaped(description),
    path,
    data: JSON.stringify(data).replaceAll('<', '\\u003c'),
  }
  return template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => parts[name] ?? whole)
}
export const pageOf = (template: string, { digest: _, ...extension }: Extension & { digest?: string }) =>
  fill(template, {
    title: extension.title + ' · Haku',
    description: extension.description,
    path: '/extensions/' + extension.slug,
    data: extension,
  })
export const widgetPageOf = (template: string, w: string, title: string) =>
  fill(template, {
    title: title + ' · Haku',
    description: `The ${title} widget for Haku, live, in every size and look.`,
    path: '/widgets/' + w,
    data: w,
  })
