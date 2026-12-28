// Turns the repository's CHANGELOG.md into src/generated/changelog.json, with the dates in src/releases.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Release } from '../src/changelog.ts'
import { json, repository, site } from './widgets.ts'

const dates = json<Record<string, string>>(new URL('src/releases.json', site)),
  releases: Release[] = []
for (const [index, raw] of readFileSync(new URL('CHANGELOG.md', repository), 'utf8').split('\n').entries()) {
  const line = raw.trim(),
    release = releases.at(-1),
    section = release?.sections.at(-1)
  if (!line || line === '# Changelog') continue
  if (line.startsWith('## ')) {
    const version = line.slice(3)
    releases.push({ version, date: dates[version] ?? null, intro: [], sections: [] })
  } else if (release && line.startsWith('### ')) release.sections.push({ title: line.slice(4), items: [] })
  else if (section && line.startsWith('- ')) section.items.push(line.slice(2))
  else if (release && !section && /^[^#>|`*-]/.test(line)) release.intro.push(line)
  else throw new Error(`CHANGELOG.md line ${index + 1} is not something the changelog page can show: ${line}`)
}
for (const version of Object.keys(dates))
  if (!releases.some((release) => release.version === version)) throw new Error(`src/releases.json has ${version}, CHANGELOG.md does not`)
mkdirSync(new URL('src/generated/', site), { recursive: true })
writeFileSync(new URL('src/generated/changelog.json', site), JSON.stringify(releases))
