// Which haku-sdk a run of .github/workflows/release-sdk.yml publishes, so a stable one never needs a Haku that isn't out:
//
//   node packages/sdk/scripts/release-plan.mjs <ref> <run number> <tag of the newest released Haku>
import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseVersion } from '../../../deploy/release.mjs'

/** What a Haku server reads of an extension. A stable SDK has this as the newest released Haku does. */
const serverFolders = ['packages/contracts/src', 'packages/extension-host/src']

/**
 * `released` is whether this version of the SDK has its tag, and `newer` the files in `serverFolders` that differ from
 * the newest released Haku.
 */
export function sdkReleasePlan({ ref, version, run, released, newer }) {
  const own = /^refs\/tags\/haku-sdk-v(.+)$/.exec(ref)?.[1]
  const haku = parseVersion(/^refs\/tags\/v(.+)$/.exec(ref)?.[1] ?? '')
  if (own !== undefined && own !== version) throw Error(`The tag is for haku-sdk ${own}, but its version is ${version}. Run the workflow on main for a preview.`)
  if (own === undefined && !haku && ref !== 'refs/heads/main') throw Error(`${ref} is not main, a Haku release or a haku-sdk release.`)
  // Its own tag may finish a release that stopped after npm.
  if (released && own === undefined) {
    if (haku) return { publish: false, version, tag: 'latest' }
    throw Error(`haku-sdk ${version} is already released. Raise version in packages/sdk/package.json first.`)
  }
  if (own === undefined && (!haku || haku.candidate)) return { publish: true, version: `${version}-next.${run}`, tag: 'next' }
  if (newer.length) throw Error(`haku-sdk ${version} needs a Haku that isn’t released. It comes out with the next Haku release. Changed since the newest one:\n${newer.join('\n')}`)
  return { publish: true, version, tag: 'latest' }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(fileURLToPath(new URL('../../..', import.meta.url)))
  const [ref, run, haku] = process.argv.slice(2)
  if (!haku) throw Error('Usage: node packages/sdk/scripts/release-plan.mjs <ref> <run number> <tag of the newest released Haku>')
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean)
  const { version } = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8'))
  const plan = sdkReleasePlan({
    ref, run, version,
    released: git('tag', '--list', `haku-sdk-v${version}`).length > 0,
    newer: git('diff', '--name-only', haku, 'HEAD', '--', ...serverFolders),
  })
  console.log(Object.entries(plan).map(([name, value]) => `${name}=${value}`).join('\n'))
}
