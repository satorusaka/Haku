import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createReleaseCheck, releaseHighlights } from '../src/v1/modules/operations/releases.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'

const release = (tag, extra = {}) => ({ tag_name: tag, draft: false, prerelease: tag.includes('-'), published_at: '2026-12-18T00:00:00Z', body: '', ...extra })
const listed = [
  release('haku-sdk-v9.0.0', { prerelease: false }), release('v0.9.0', { draft: true }), release('v0.4.0-rc.1'),
  release('v0.2.0', { body: '## What’s new\n- Charts' }), release('v0.3.0'), release('v0.1.0-preview.1'),
]
const check = (version, list = listed) => createReleaseCheck(version, async () => list)()

test('a release server hears about newer stable Haku releases only', async () => {
  const older = await check('v0.2.0')
  assert.equal(older.status, 'available')
  assert.equal(older.latest.version, '0.3.0')
  assert.deepEqual(older.running, {
    version: '0.2.0', publishedAt: '2026-12-18T00:00:00Z', url: 'https://github.com/satorusaka/Haku/releases/tag/v0.2.0', notes: ['Charts'], moreNotes: 0,
  })
  assert.equal((await check('0.3.0')).status, 'current')
  assert.equal((await check('0.4.0-rc.0')).latest.version, '0.4.0-rc.1', 'A prerelease server hears about prereleases.')
  const unlisted = await check('0.5.0')
  assert.deepEqual([unlisted.status, unlisted.running], ['current', null])
})

test('a source build has nothing to compare, but shows the latest release', async () => {
  const source = await check('dev')
  assert.deepEqual([source.status, source.running, source.latest.version], ['source', null, '0.3.0'])
  assert.equal((await check('dev', [release('v0.1.0-preview.1')])).latest.version, '0.1.0-preview.1')
  assert.deepEqual(await check('dev', []), { status: 'source', running: null, latest: null })
})

test('GitHub is read once for everyone, not again for hours, and its failures are not repeated at once', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T00:00:00Z') })
  let reads = 0
  let fail = true
  const releases = createReleaseCheck('0.2.0', async () => {
    reads++
    if (fail) throw new HttpReadError('unreachable')
    return listed
  })
  assert.equal((await releases()).status, 'unknown')
  await releases()
  assert.equal(reads, 1)
  fail = false
  t.mock.timers.tick(16 * 60_000)
  const [first, second] = await Promise.all([releases(), releases()])
  assert.deepEqual([first.status, second.status, reads], ['available', 'available', 2])
  t.mock.timers.tick(5 * 60 * 60_000)
  await releases()
  assert.equal(reads, 2)
  fail = true
  t.mock.timers.tick(2 * 60 * 60_000)
  assert.equal((await releases()).status, 'available', 'The last list stays in use.')
  assert.equal(reads, 3)
})

test('highlights are the list under What’s new, as plain text', () => {
  assert.deepEqual(releaseHighlights('Intro\n- not this\n## What’s New\r\n\r\n* **Guided** setup\r\n- [Charts](https://x.test/a) and `gauges`\n  - nested\n## Image\n- sha256:abc'),
    { notes: ['Guided setup', 'Charts and gauges'], moreNotes: 0 })
  assert.deepEqual(releaseHighlights("## What's Changed\n* Draw covers by @someone in https://github.com/satorusaka/Haku/pull/1"), { notes: ['Draw covers'], moreNotes: 0 })
  assert.deepEqual(releaseHighlights('## Image and setup\n- Image `ghcr.io/x`'), { notes: [], moreNotes: 0 })
  assert.deepEqual(releaseHighlights('## What’s new\n' + '- Thing\n'.repeat(20) + '## Fixes\n- Other'), { notes: Array(6).fill('Thing'), moreNotes: 14 })
  const [long] = releaseHighlights('## What’s new\n- ' + 'word, '.repeat(60)).notes
  assert.match(long, /word…$/)
  assert.ok(long.length <= 200)
  assert.equal(releaseHighlights('## What’s new\n- ' + 'x'.repeat(300)).notes[0].length, 200)
})
