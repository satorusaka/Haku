// What a release is made of, read from its tag, CHANGELOG.md and the changes since the last stable release.
//
//   node deploy/release.mjs changes              settings, migrations and compose.yaml since the last stable release, for writing the notes
//   node deploy/release.mjs check <version>      whether the version and its notes can be released; prints the workflow's outputs
//   node deploy/release.mjs branch <version> <branch>...   which of the branches that have the commit it is released from
//   node deploy/release.mjs assets <version> <folder>   compose.yaml, example.env, notes.md and SHA256SUMS
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hakuFeatures, hakuIsAtLeast } from '../packages/extension-host/src/haku-version.ts'

const image = 'ghcr.io/satorusaka/haku'
const migrationsFolder = 'apps/server/migrations/v1/'
const headings = ['Breaking changes', 'New or changed settings', 'Migration steps', 'What’s new', 'Fixes']

export function parseVersion(text) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.([1-9]\d*))?$/.exec(text)
  if (!match) return
  const [major, minor, patch] = match.slice(1, 4).map(Number)
  return { text, major, minor, patch, candidate: match[4] ? Number(match[4]) : undefined, stable: `${major}.${minor}.${patch}` }
}

export function compareVersions(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch || (a.candidate ?? Infinity) - (b.candidate ?? Infinity) || 0
}

/** The stable release a version follows, and the image tags it moves. A tag never moves back to an older release. */
export function releasePlan(version, released) {
  const stable = released.filter(item => item.candidate === undefined && item.text !== version.text).toSorted(compareVersions)
  const previous = stable.findLast(item => compareVersions(item, version) < 0)
  const latest = version.candidate === undefined && !stable.some(item => compareVersions(item, version) > 0)
  const newestPatch = version.candidate === undefined
    && !stable.some(item => item.major === version.major && item.minor === version.minor && item.patch > version.patch)
  return {
    previous, latest,
    tags: [version.text, ...(newestPatch ? [`${version.major}.${version.minor}`] : []), ...(latest ? ['latest'] : [])],
  }
}

/** The versions of the tags. Given the tags of the published releases, one to a line, it leaves out a tag whose release failed. */
export function publishedVersions(tags, published) {
  const names = published?.split('\n')
  return tags.filter(tag => !names || names.includes(tag)).flatMap(tag => parseVersion(tag.slice(1)) ?? [])
}

/** The branch a version's commit is released from, of those that have it. A patch can also come from its own release branch. */
export function releaseBranch(version, branches) {
  const own = version.patch ? [`release/${version.major}.${version.minor}`] : []
  const found = ['main', ...own].find(branch => branches.includes(branch))
  if (!found) throw Error(`The commit of ${version.text} isn’t on ${['main', ...own].join(' or ')}.`)
  return found
}

/** The notes under a version's heading, such as `## 0.1.0`. A release candidate uses the notes of the version it is for. */
export function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/)
  const start = lines.findIndex(line => line.trim() === '## ' + version.stable)
  if (start < 0) return
  const end = lines.findIndex((line, index) => index > start && /^## /.test(line))
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim()
}

export function noteProblems(notes) {
  const found = [...notes.matchAll(/^### (.+)$/gm)].map(match => match[1].trim())
  const problems = found.filter(heading => !headings.includes(heading)).map(heading => `"${heading}" is not one of the headings: ${headings.join(', ')}.`)
  const known = found.filter(heading => headings.includes(heading)).map(heading => headings.indexOf(heading))
  if (known.some((place, index) => index && place <= known[index - 1])) problems.push(`Put the headings in this order: ${headings.join(', ')}.`)
  if (!found.length) problems.push('The notes have no headings.')
  return problems
}

/** Every setting a person can put in `.env`, with how Compose reads it. */
export function settings(compose, example) {
  const found = new Map([...example.matchAll(/^#? ?(HAKU_[A-Z0-9_]+)=/gm)].map(match => [match[1], '']))
  for (const [, name, use] of compose.matchAll(/\$\{(HAKU_[A-Z0-9_]+)([^}]*)\}/g)) found.set(name, use)
  // Its default is a published image in a release and a local one here, so it always differs.
  if (found.has('HAKU_IMAGE')) found.set('HAKU_IMAGE', '')
  return found
}

export function settingChanges(before, after) {
  return [
    ...[...after.keys()].filter(name => !before.has(name)).map(name => ({ name, change: 'added' })),
    ...[...before.keys()].filter(name => !after.has(name)).map(name => ({ name, change: 'removed' })),
    ...[...after].filter(([name, use]) => before.has(name) && before.get(name) !== use).map(([name]) => ({ name, change: 'changed' })),
  ]
}

/** Whether compose.yaml does anything new. Its comments don't count. */
export function composeChanged(before, after) {
  const lines = text => text.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith('#')).join('\n')
  return lines(before) !== lines(after)
}

const imageTag = version => version.candidate === undefined ? `${version.major}.${version.minor}` : version.text

/**
 * The repository's compose.yaml, running a published image unless `.env` names another. A stable release runs its minor
 * version's tag, such as 0.1, so a pull brings the later fixes. A candidate runs itself.
 */
export function releasedCompose(compose, version) {
  const source = '${HAKU_IMAGE:-haku:local}'
  if (!compose.includes(source)) throw Error('compose.yaml no longer uses ' + source)
  return compose.replaceAll(source, `\${HAKU_IMAGE:-${image}:${imageTag(version)}}`)
}

/** The repository's example.env, naming the same version as its compose.yaml, so turning the line on changes nothing. */
export function releasedExample(example, version) {
  const line = /^# HAKU_IMAGE=.*$/m
  if (!line.test(example)) throw Error('example.env no longer has a # HAKU_IMAGE= line')
  return example.replace(line, `# HAKU_IMAGE=${image}:${imageTag(version)}`)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const releasedVersions = () => publishedVersions(git('tag', '--list', 'v*').split('\n'), process.env.HAKU_PUBLISHED_RELEASES)

function changesSince(previous) {
  if (!previous) return { settings: [], migrations: [], compose: false }
  const tag = 'v' + previous.text
  const at = path => git('show', `${tag}:${path}`)
  const differences = git('diff', '--no-renames', '--name-status', tag, 'HEAD', '--', migrationsFolder).split('\n').filter(Boolean).map(line => line.split('\t'))
  const edited = differences.filter(([status]) => status !== 'A')
  if (edited.length) throw Error('A released migration can’t change: ' + edited.map(([, path]) => path.slice(migrationsFolder.length)).join(', '))
  return {
    settings: settingChanges(settings(at('compose.yaml'), at('example.env')), settings(readFileSync('compose.yaml', 'utf8'), readFileSync('example.env', 'utf8'))),
    migrations: differences.map(([, path]) => path.slice(migrationsFolder.length)),
    compose: composeChanged(at('compose.yaml'), readFileSync('compose.yaml', 'utf8')),
  }
}

export function releaseProblems(version, previous, changes, notes) {
  if (!notes) return [`CHANGELOG.md has no notes under "## ${version.stable}".`]
  const problems = noteProblems(notes)
  if (previous && previous.major === version.major && previous.minor === version.minor && changes.migrations.length) {
    problems.push(`A patch release has no migrations, so that it can be undone without a backup. Release this as ${version.major}.${version.minor + 1}.0: ${changes.migrations.join(', ')}`)
  }
  for (const { name, change } of changes.settings) {
    if (!new RegExp(`\\b${name}\\b`).test(notes)) problems.push(`The notes don’t mention ${name}, which was ${change} since ${previous.text}.`)
  }
  if (changes.compose && !/\bcompose\.yaml\b/.test(notes)) {
    problems.push(`compose.yaml changed since ${previous.text}, and people keep theirs unless the notes say to replace it. Say whether they need the new one.`)
  }
  return problems
}

/** The haku-sdk that comes out with this version, and what changed in it since its own tag, if it has one. */
function sdkRelease() {
  const { version } = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8'))
  const tag = 'haku-sdk-v' + version
  const released = git('tag', '--list', tag).trim() === tag
  const changed = released ? git('diff', '--name-only', tag, 'HEAD', '--', 'packages/sdk/src', 'packages/contracts/src').split('\n').filter(Boolean) : []
  return { version, features: hakuFeatures, released, changed }
}

export function sdkProblems(version, sdk) {
  const problems = []
  const early = sdk.features.filter(feature => !hakuIsAtLeast(version.stable, feature.since))
  if (early.length) problems.push(`haku-sdk has features that need a later Haku, as packages/extension-host/src/haku-version.ts says:\n${early.map(({ name, since }) => `${name}: ${since}`).join('\n')}`)
  if (sdk.released && sdk.changed.length) {
    problems.push(`haku-sdk changed since ${sdk.version}. Raise version in packages/sdk/package.json and write its notes, so that it comes out with this release:\n${sdk.changed.join('\n')}`)
  }
  return problems
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(fileURLToPath(new URL('..', import.meta.url)))
  const [command, text, folder] = process.argv.slice(2)
  if (command === 'changes') {
    const previous = releasedVersions().filter(item => item.candidate === undefined).toSorted(compareVersions).at(-1)
    const { settings: changed, migrations, compose } = changesSince(previous)
    console.log(previous ? `Since ${previous.text}` : 'There is no stable release yet.')
    for (const { name, change } of changed) console.log(`Setting ${change}: ${name}`)
    for (const name of migrations) console.log('Migration: ' + name)
    if (compose) console.log('compose.yaml changed')
  } else if (command === 'branch') {
    const version = parseVersion(text ?? '')
    if (!version) throw Error('Usage: node deploy/release.mjs branch <version> <branch>...')
    console.log('branch=' + releaseBranch(version, process.argv.slice(4)))
  } else {
    const version = parseVersion(text ?? '')
    if (!version || !['check', 'assets'].includes(command)) throw Error('Usage: node deploy/release.mjs changes, check <version>, branch <version> <branch>... or assets <version> <folder>. A version is 0.1.0 or 0.1.0-rc.1.')
    const notes = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version)
    if (command === 'check') {
      const { previous, latest, tags } = releasePlan(version, releasedVersions())
      const problems = [...releaseProblems(version, previous, changesSince(previous), notes), ...sdkProblems(version, sdkRelease())]
      for (const problem of problems) console.error(problem)
      if (problems.length) process.exitCode = 1
      else console.log([`version=${version.text}`, `previous=${previous?.text ?? ''}`, `latest=${latest}`, `prerelease=${version.candidate !== undefined}`, `tags=${tags.join(' ')}`].join('\n'))
    } else {
      mkdirSync(folder)
      const files = { 'compose.yaml': releasedCompose(readFileSync('compose.yaml', 'utf8'), version), 'example.env': releasedExample(readFileSync('example.env', 'utf8'), version) }
      for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content)
      writeFileSync(join(folder, 'SHA256SUMS'), Object.entries(files).map(([name, content]) => `${createHash('sha256').update(content).digest('hex')}  ${name}\n`).join(''))
      writeFileSync(join(folder, 'notes.md'), notes + '\n')
    }
  }
}
