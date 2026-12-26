// Prints a version's notes from packages/sdk/CHANGELOG.md, for its GitHub release: node packages/sdk/scripts/release-notes.mjs <version>
//
// GitHub's generated notes would list every pull request in the repository since the last SDK tag.
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { noteProblems, parseVersion, releaseNotes } from '../../../deploy/release.mjs'

const changelog = new URL('../CHANGELOG.md', import.meta.url)

export function sdkReleaseNotes(text) {
  const version = parseVersion(text)
  if (!version) throw Error('Usage: node packages/sdk/scripts/release-notes.mjs <version>, such as 0.5.0.')
  const notes = releaseNotes(readFileSync(changelog, 'utf8'), version)
  if (!notes) throw Error(`packages/sdk/CHANGELOG.md has no notes under "## ${version.stable}".`)
  const problems = noteProblems(notes)
  if (problems.length) throw Error(problems.join('\n'))
  return notes
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(sdkReleaseNotes(process.argv[2] ?? ''))
