import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { releaseHighlights } from '../apps/server/src/v1/modules/operations/releases.ts'
import { composeChanged, noteProblems, parseVersion, publishedVersions, releaseBranch, releaseNotes, releasePlan, releaseProblems, releasedCompose, releasedExample, sdkProblems, settingChanges, settings } from './release.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const versions = (...list) => list.map(parseVersion)
const plan = (version, ...released) => {
  const { previous, ...rest } = releasePlan(parseVersion(version), versions(...released))
  return { previous: previous?.text, ...rest }
}

test('a tag names a release or a release candidate', () => {
  for (const text of ['0.1.0', '1.20.3', '0.1.0-rc.1']) assert.equal(parseVersion(text).text, text)
  for (const text of ['0.1', '01.0.0', '0.1.0-rc.0', '0.1.0-beta.1', '0.1.0+x', 'v0.1.0', '']) assert.equal(parseVersion(text), undefined)
})

test('image tags only move forward, and a candidate moves none', () => {
  assert.deepEqual(plan('0.1.0-rc.1'), { previous: undefined, latest: false, tags: ['0.1.0-rc.1'] })
  assert.deepEqual(plan('0.1.0', '0.1.0-rc.1', '0.1.0'), { previous: undefined, latest: true, tags: ['0.1.0', '0.1', 'latest'] })
  assert.deepEqual(plan('0.10.0', '0.9.0', '0.2.0'), { previous: '0.9.0', latest: true, tags: ['0.10.0', '0.10', 'latest'] })
  assert.deepEqual(plan('0.1.2', '0.1.1', '0.2.0'), { previous: '0.1.1', latest: false, tags: ['0.1.2', '0.1'] })
  assert.deepEqual(plan('0.1.1', '0.1.0', '0.1.2'), { previous: '0.1.0', latest: false, tags: ['0.1.1'] })
  assert.deepEqual(plan('0.2.0-rc.2', '0.1.0', '0.2.0-rc.1'), { previous: '0.1.0', latest: false, tags: ['0.2.0-rc.2'] })
})

test('a tag whose release failed is not a release to upgrade from', () => {
  const published = (tags, ...names) => publishedVersions(tags, names.join('\n')).map(item => item.text)
  assert.deepEqual(published(['v0.3.0', 'v0.3.1'], 'v0.3.0', 'haku-sdk-v0.8.0'), ['0.3.0'])
  assert.deepEqual(published(['v0.3.0'], ''), [])
  assert.deepEqual(publishedVersions(['v0.3.0', 'v0.3.1', 'vnext']).map(item => item.text), ['0.3.0', '0.3.1'])
})

test('a patch can come from its own release branch, and any other version only from main', () => {
  const from = (version, ...branches) => releaseBranch(parseVersion(version), branches)
  assert.equal(from('0.3.1', 'claude/x', 'release/0.3'), 'release/0.3')
  assert.equal(from('0.3.1-rc.1', 'release/0.3'), 'release/0.3')
  assert.equal(from('0.3.1', 'release/0.3', 'main'), 'main')
  assert.equal(from('0.4.0', 'main'), 'main')
  assert.throws(() => from('0.3.1', 'release/0.2'), /main or release\/0\.3/)
  assert.throws(() => from('0.4.0', 'release/0.4'), /isn’t on main\./)
  assert.throws(() => from('0.3.1'), /main or release\/0\.3/)
})

test('a release takes its own section of the changelog', () => {
  const changelog = '# Changelog\n\n## 0.2.0\n\n### Fixes\n\n- Two\n\n## 0.1.0\n\n### What’s new\n\n- One\n'
  assert.equal(releaseNotes(changelog, parseVersion('0.2.0-rc.1')), '### Fixes\n\n- Two')
  assert.deepEqual(releaseHighlights(releaseNotes(changelog, parseVersion('0.1.0'))), { notes: ['One'], moreNotes: 0 })
  assert.equal(releaseNotes(changelog, parseVersion('0.1.1')), undefined)
})

test('notes keep their headings in order', () => {
  assert.deepEqual(noteProblems('### Breaking changes\n\n- A\n\n### What’s new\n\n- B'), [])
  assert.match(noteProblems('### Fixes\n\n- A\n\n### Breaking changes\n\n- B').join(), /in this order/)
  assert.match(noteProblems('### Features\n\n- A').join(), /not one of the headings/)
  assert.match(noteProblems('- A').join(), /no headings/)
})

test('notes have to name each setting that changed, and a patch has no migrations', () => {
  const before = settings('${HAKU_A:-1} ${HAKU_B:-} ${HAKU_IMAGE:-one}', '# HAKU_OLD=\n')
  const after = settings('${HAKU_A:-2} ${HAKU_B:-} ${HAKU_IMAGE:-two}', 'HAKU_NEW=1\n')
  const changed = settingChanges(before, after)
  assert.deepEqual(changed, [{ name: 'HAKU_NEW', change: 'added' }, { name: 'HAKU_OLD', change: 'removed' }, { name: 'HAKU_A', change: 'changed' }])
  const notes = '### New or changed settings\n\n- `HAKU_NEW` replaces `HAKU_OLD`.'
  const problems = (version, migrations) => releaseProblems(parseVersion(version), parseVersion('0.1.0'), { settings: changed, migrations }, notes)
  assert.deepEqual(problems('0.2.0', ['0200_x.sql']), ['The notes don’t mention HAKU_A, which was changed since 0.1.0.'])
  assert.match(problems('0.1.1', ['0200_x.sql']).join(), /Release this as 0\.2\.0: 0200_x\.sql/)
})

test('notes have to say what to do about a compose.yaml that changed', () => {
  assert.equal(composeChanged('# One\na: 1\n', '# Two\n\na: 1\n'), false)
  assert.equal(composeChanged('a: 1\n', 'a: 2\n'), true)
  const problems = (compose, notes) => releaseProblems(parseVersion('0.2.0'), parseVersion('0.1.0'), { settings: [], migrations: [], compose }, notes)
  assert.match(problems(true, '### Fixes\n\n- A').join(), /compose\.yaml changed since 0\.1\.0/)
  assert.deepEqual(problems(true, '### Migration steps\n\n- Replace `compose.yaml`.'), [])
  assert.deepEqual(problems(false, '### Fixes\n\n- A'), [])
})

test('a release brings an SDK that needs no newer Haku, under a new version when it changed', () => {
  const problems = (version, { since = '0.3.0', released = false, changed = [] } = {}) =>
    sdkProblems(parseVersion(version), { version: '0.8.0', features: [{ since, name: 'A thing' }], released, changed })
  assert.deepEqual(problems('0.3.0-rc.1'), [])
  assert.match(problems('0.2.1').join(), /need a later Haku.*A thing: 0\.3\.0/s)
  assert.deepEqual(problems('0.3.1', { released: true }), [])
  assert.match(problems('0.4.0', { released: true, changed: ['packages/sdk/src/init.ts'] }).join(), /Raise version.*init\.ts/s)
  assert.deepEqual(problems('0.4.0', { changed: ['packages/sdk/src/init.ts'] }), [])
})

test('the repository’s own files can be released', () => {
  const compose = releasedCompose(read('compose.yaml'), parseVersion('0.1.0'))
  assert.equal(compose.match(/ghcr\.io\/satorusaka\/haku:0\.1\}/g).length, 3, 'a stable release runs its minor version, for later fixes')
  const candidate = releasedCompose(read('compose.yaml'), parseVersion('0.1.0-rc.1'))
  assert.equal(candidate.match(/ghcr\.io\/satorusaka\/haku:0\.1\.0-rc\.1\}/g).length, 3, 'a candidate runs itself')
  assert.ok(!compose.includes('haku:local'))
  for (const version of ['0.1.0', '0.1.0-rc.1'].map(parseVersion)) {
    const named = /^# HAKU_IMAGE=(.+)$/m.exec(releasedExample(read('example.env'), version))[1]
    assert.ok(releasedCompose(read('compose.yaml'), version).includes(`\${HAKU_IMAGE:-${named}}`), 'example.env names the version compose.yaml runs')
  }
  const template = [...read('example.env').matchAll(/^#? ?(HAKU_[A-Z0-9_]+)=/gm)].map(match => match[1])
  assert.deepEqual(template.toSorted(), [...settings(compose, '').keys()].toSorted(), 'example.env and compose.yaml name the same settings')
  const [, newest] = /^## (\S+)$/m.exec(read('CHANGELOG.md'))
  assert.deepEqual(noteProblems(releaseNotes(read('CHANGELOG.md'), parseVersion(newest))), [])
})
