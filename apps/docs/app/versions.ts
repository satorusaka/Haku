import released from '../versions.json' with { type: 'json' }
import { docsRoute } from './site.ts'

export type Guide = keyof typeof released

/** One version of a guide: a release, with its tag, or `next`, which is main. */
export type Version = { guide: Guide; name: string; tag?: string; url: string; isDefault: boolean }

/** `product` is what the versions of a guide are versions of. */
export const guides: Record<Guide, { title: string; product: string }> = {
  use: { title: 'Use Haku', product: 'Haku' },
  extend: { title: 'Build extensions', product: 'haku-sdk' },
}
export const guideNames = Object.keys(guides) as Guide[]

/** The versions of each guide, newest first, then next. The first one has the plain address. */
export const versions = Object.fromEntries(guideNames.map(guide => {
  const releases: { version: string; tag: string }[] = released[guide]
  const all = [...releases.map(({ version, tag }) => ({ name: version, tag })), { name: 'next' }]
  return [guide, all.map((version, index): Version => ({
    ...version, guide, isDefault: index === 0, url: `${docsRoute}/${guide}${index === 0 ? '' : `/${version.name}`}`,
  }))]
})) as Record<Guide, Version[]>

export const allVersions = guideNames.flatMap(guide => versions[guide])
export const defaultVersion = (guide: Guide) => versions[guide][0]!
export const nextVersion = (guide: Guide) => versions[guide].at(-1)!

/** The version that a page belongs to, from its address. */
export function versionAt(pathname: string) {
  return allVersions.filter(({ url }) => pathname === url || pathname.startsWith(`${url}/`)).sort((a, b) => b.url.length - a.url.length)[0]
}

/** What the reader of a version sees around it, such as in search: the newest release of every guide, next of every guide,
 * or for an older release only itself. */
export type Edition = { name: string; versions: Version[] }

const latest: Edition = { name: 'latest', versions: guideNames.map(defaultVersion) }
const next: Edition = { name: 'next', versions: guideNames.map(nextVersion) }

export function editionOf(version?: Version): Edition {
  if (!version || version.isDefault) return latest
  return version.tag ? { name: `${version.guide}-${version.name}`, versions: [version] } : next
}

export const editions = [...new Map(allVersions.map(version => [editionOf(version).name, editionOf(version)])).values()]

/** Where another guide opens from here. */
export const guideFrom = (edition: Edition, guide: Guide) => edition.versions.find(version => version.guide === guide) ?? defaultVersion(guide)

export const searchIndex = ({ name }: Edition) => `/search/${name}.json`
