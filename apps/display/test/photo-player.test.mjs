import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPhotoPlayer, shapedLike, photosAhead } from '../src/photo-player.ts'

const photo = (id, width = 1600, height = 900) => ({ id: String(id), width, height })
const photos = (count, from = 1) => Array.from({ length: count }, (_, index) => photo(from + index))
const settle = async () => { for (let i = 0; i < 200; i++) await null }

/** A player on a clock the test moves, with photos that load unless the test says they are out of reach. */
function setup({ storage = new Map(), at = 0 } = {}) {
  const clock = { now: at, timer: undefined }
  const reach = { ok: () => true }
  const loads = [], kept = []
  const player = createPhotoPlayer({
    key: 'display',
    storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    show: async src => { loads.push(src); return reach.ok(src) },
    fetchAhead: async src => reach.ok(src),
    keep: list => kept.push(list),
    now: () => clock.now,
    timers: { set: (run, ms) => (clock.timer = { run, at: clock.now + ms }), clear: timer => { if (clock.timer === timer) clock.timer = undefined } },
  })
  return {
    player, clock, reach, loads, kept, storage,
    shown: () => player.getSnapshot()?.photo.id,
    set: (list, more = {}) => { player.set({ photos: list, intervalMs: 60_000, look: 'sharp', src: item => `/${item.id}`, ...more }); return settle() },
    run: running => { player.run(running); return settle() },
    async pass(ms) {
      const end = clock.now + ms
      while (clock.timer && clock.timer.at <= end) { const { run, at: due } = clock.timer; clock.timer = undefined; clock.now = due; run(); await settle() }
      clock.now = end
    },
  }
}

test('photos change every interval, in the order of the list, and start again at its end', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  assert.equal(t.shown(), '1')
  await t.pass(59_000); assert.equal(t.shown(), '1')
  await t.pass(1000); assert.equal(t.shown(), '2')
  await t.pass(60_000); assert.equal(t.shown(), '3')
  await t.pass(60_000); assert.equal(t.shown(), '1')
})

test('a page away keeps its photo and the time it had left', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  await t.pass(40_000)
  await t.run(false)
  await t.pass(600_000)
  assert.equal(t.shown(), '1')
  await t.run(true)
  await t.pass(19_000); assert.equal(t.shown(), '1')
  await t.pass(1000); assert.equal(t.shown(), '2')
})

test('a photo that is ready during a swipe waits until the pages rest', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  let arrive
  t.reach.ok = () => new Promise(resolve => { arrive = () => resolve(true) })
  await t.pass(60_000)
  await t.run(false)
  arrive()
  await settle()
  assert.equal(t.shown(), '1')
  t.reach.ok = () => true
  await t.run(true)
  assert.equal(t.shown(), '2')
})

test('a restart carries on where it was', async () => {
  const t = setup()
  await t.set(photos(5))
  await t.run(true)
  await t.pass(130_000)
  assert.equal(t.shown(), '3')
  const soon = setup({ storage: t.storage, at: t.clock.now + 5000 })
  await soon.set(photos(5))
  await soon.run(true)
  assert.equal(soon.shown(), '3')
  await soon.pass(45_000); assert.equal(soon.shown(), '4', 'after the time it had left')
  const later = setup({ storage: t.storage, at: t.clock.now + 3_600_000 })
  await later.set(photos(5))
  assert.equal(later.shown(), '5', 'its time was up')
})

test('a new list keeps the photo on screen while it is still in it', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  await t.pass(60_000)
  await t.set([photo(9), photo(2), photo(7)])
  assert.equal(t.shown(), '2')
  await t.pass(60_000)
  assert.equal(t.shown(), '7')
  await t.set([photo(4), photo(5)])
  assert.ok(['4', '5'].includes(t.shown()), 'a photo that left the list goes')
  await t.set([])
  assert.equal(t.shown(), undefined)
  assert.deepEqual(t.kept.at(-1), [])
})

test('it keeps the photo on screen and the next 20', async () => {
  const t = setup()
  await t.set(photos(40))
  assert.equal(photosAhead, 20)
  assert.deepEqual(t.kept.at(-1), photos(21).map(item => `/${item.id}`))
  await t.run(true)
  await t.pass(60_000)
  assert.equal(t.kept.at(-1).at(-1), '/22')
  assert.equal(t.kept.at(-1).includes('/1'), false)
})

test('out of reach, it goes round the photos it has', async () => {
  const t = setup()
  await t.set(photos(60))
  await t.run(true)
  const saved = new Set(t.kept.at(-1))
  t.reach.ok = src => saved.has(src)
  for (let id = 2; id <= 21; id++) { await t.pass(60_000); assert.equal(t.shown(), String(id)) }
  await t.pass(60_000)
  assert.equal(t.shown(), '1', 'back to the first it kept')
  await t.pass(60_000)
  assert.equal(t.shown(), '2')
  assert.deepEqual(new Set(t.kept.at(-1)), saved, 'nothing it has is dropped')
})

test('a photo that never loads is passed over, and nothing changes while none does', async () => {
  const t = setup()
  t.reach.ok = src => src !== '/2'
  await t.set(photos(4))
  await t.run(true)
  await t.pass(60_000)
  assert.equal(t.shown(), '3')
  t.reach.ok = () => false
  await t.pass(60_000)
  assert.equal(t.shown(), '3')
  t.reach.ok = () => true
  await t.pass(60_000)
  assert.equal(t.shown(), '4')
})

test('nothing loads at first: it tries again soon', async () => {
  const t = setup()
  t.reach.ok = () => false
  await t.set(photos(3))
  assert.equal(t.shown(), undefined)
  t.reach.ok = () => true
  await t.pass(30_000)
  assert.equal(t.shown(), '1')
})

test('one photo is a still', async () => {
  const t = setup()
  await t.set(photos(1))
  await t.run(true)
  await t.pass(600_000)
  assert.deepEqual(t.loads, ['/1'])
})

test('another size or blur loads the photo on screen again', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  await t.pass(60_000)
  await t.set(photos(3), { look: 'soft', src: item => `/${item.id}?blur=20` })
  assert.equal(t.player.getSnapshot().src, '/2?blur=20')
})

test('photos shaped like the screen are preferred', () => {
  const wide = photo('wide'), tall = photo('tall', 900, 1600)
  assert.deepEqual(shapedLike([wide, tall], { width: 1280, height: 800 }, 'match'), [wide])
  assert.deepEqual(shapedLike([wide, tall], { width: 800, height: 1280 }, 'match'), [tall])
  assert.deepEqual(shapedLike([wide], { width: 800, height: 1280 }, 'match'), [wide], 'the rest when none are')
  assert.deepEqual(shapedLike([wide, tall], { width: 800, height: 1280 }, 'any'), [wide, tall])
})

test('a tap shows the next photo at once and gives it its whole time (HAK-566)', async () => {
  const t = setup()
  await t.set(photos(3))
  await t.run(true)
  await t.pass(50_000)
  t.player.next(); await settle()
  assert.equal(t.shown(), '2')
  assert.equal(t.player.getSnapshot().asked, true)
  await t.pass(59_000); assert.equal(t.shown(), '2')
  await t.pass(1000); assert.equal(t.shown(), '3')
  assert.equal(t.player.getSnapshot().asked, undefined, 'a photo whose time had come')
  t.player.next(); await settle()
  assert.equal(t.shown(), '1', 'round again')
})

test('quick taps skip ahead, one photo each, even while one loads (HAK-566)', async () => {
  const t = setup()
  await t.set(photos(6))
  await t.run(true)
  const arrive = []
  t.reach.ok = () => new Promise(resolve => arrive.push(() => resolve(true)))
  t.player.next(); t.player.next(); t.player.next()
  await settle()
  arrive.forEach(run => run())
  await settle()
  assert.equal(t.shown(), '4')
})

test('two taps with two photos still change it (HAK-566)', async () => {
  const t = setup()
  await t.set(photos(2))
  await t.run(true)
  t.player.next(); t.player.next()
  await settle()
  assert.equal(t.shown(), '2')
})

test('a tap goes past a photo that is out of reach, and keeps this one when all are (HAK-566)', async () => {
  const t = setup()
  await t.set(photos(4))
  await t.run(true)
  t.reach.ok = src => src !== '/2'
  t.player.next(); await settle()
  assert.equal(t.shown(), '3')
  t.reach.ok = () => false
  t.player.next(); await settle()
  assert.equal(t.shown(), '3')
  t.reach.ok = () => true
  t.player.next(); await settle()
  assert.equal(t.shown(), '4', 'the next tap starts from the photo on screen')
})

test('there is a next photo only with more than one (HAK-566)', async () => {
  const t = setup()
  assert.equal(t.player.hasNext(), false)
  await t.set(photos(1))
  await t.run(true)
  assert.equal(t.player.hasNext(), false)
  t.player.next(); await settle()
  assert.equal(t.shown(), '1')
  await t.set(photos(2))
  assert.equal(t.player.hasNext(), true)
})
