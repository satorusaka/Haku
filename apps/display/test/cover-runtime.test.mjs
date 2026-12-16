import assert from 'node:assert/strict'
import { test } from 'node:test'
import { close, emptyCovers, eventSignal, navigated, raise, republished, restoreTarget, smartRotateSignal, tick, wake } from '../src/cover-runtime.ts'

const publication = { pages: ['home', 'kitchen', 'music'], home: 'home' }
const saver = { id: 'saver', rank: 'screenSaver', at: 0 }
const music = (at, more = {}) => ({ id: 'music-' + at, rank: 'cover', at, dedupe: 'player.living', ...more })
const alarm = { id: 'smoke', rank: 'critical', at: 5, dedupe: 'smoke.hall' }
const rotate = (page, at = 3) => ({ id: 'rotate-' + page, rank: 'rotate', at, page })
const showing = effect => effect.state.showing?.id

test('precedence: who shows when a signal arrives over another', () => {
  const cases = [
    // [showing first, then arriving, expected showing, expected waiting ids]
    [saver, music(1), 'music-1', []],
    [music(1), saver, 'music-1', []],
    [music(1), alarm, 'smoke', ['music-1']],
    [alarm, music(1), 'smoke', ['music-1']],
    [music(1), { ...music(2), dedupe: 'player.kitchen' }, 'music-2', []],
    [alarm, { ...alarm, id: 'co', dedupe: 'co.hall', at: 6 }, 'co', []],
  ]
  for (const [first, second, expected, waiting] of cases) {
    const opened = raise(emptyCovers, first, 'kitchen', 0).state
    const effect = raise(opened, second, 'kitchen', 1)
    assert.equal(showing(effect), expected, `${first.id} then ${second.id}`)
    assert.deepEqual(effect.state.waiting.map(item => item.id), waiting, `${first.id} then ${second.id}`)
    assert.equal(effect.state.returnTo, 'kitchen')
  }
})

test('a repeat of the showing occurrence extends it instead of opening another', () => {
  const opened = raise(emptyCovers, music(1, { expiresAt: 100 }), 'home', 1).state
  const repeat = raise(opened, music(50, { id: 'other', expiresAt: 200 }), 'home', 50)
  assert.equal(repeat.changed, false)
  assert.equal(showing(repeat), 'music-1')
  assert.equal(repeat.state.showing.expiresAt, 200)
  // A waiting occurrence is replaced, not queued twice.
  const under = raise(raise(opened, alarm, 'home', 5).state, music(60, { id: 'again', expiresAt: 300 }), 'home', 60)
  assert.deepEqual(under.state.waiting.map(item => item.id), ['again'])
})

test('waiting signals show next, and expire while they wait', () => {
  let state = raise(emptyCovers, alarm, 'music', 0).state
  state = raise(state, music(1, { expiresAt: 10 }), 'music', 1).state
  const later = close(state, 'smoke', 20, publication)
  assert.equal(showing(later), undefined)
  assert.equal(later.navigate, 'music')
  const soon = close(state, 'smoke', 5, publication)
  assert.equal(showing(soon), 'music-1')
  assert.equal(tick(soon.state, 11, publication).navigate, 'music')
})

test('rotate ends the screen saver, moves free pages and steers where covers return', () => {
  const asleep = raise(emptyCovers, saver, 'home', 0).state
  const woken = raise(asleep, rotate('music'), 'home', 3)
  assert.equal(showing(woken), undefined)
  assert.equal(woken.navigate, 'music')
  assert.equal(raise(emptyCovers, rotate('kitchen'), 'home', 3).navigate, 'kitchen')
  const covered = raise(raise(emptyCovers, music(1), 'home', 1).state, rotate('kitchen'), 'home', 3)
  assert.equal(showing(covered), 'music-1')
  assert.equal(covered.navigate, undefined)
  assert.equal(close(covered.state, 'music-1', 4, publication).navigate, 'kitchen')
})

test('restore goes back to a published page, else Home, and deliberate navigation wins', () => {
  assert.equal(restoreTarget('music', publication), 'music')
  assert.equal(restoreTarget('garage', publication), 'home')
  assert.equal(restoreTarget(undefined, publication), 'home')
  const covered = raise(emptyCovers, music(1), 'kitchen', 1).state
  assert.equal(close(navigated(covered, 'music'), 'music-1', 2, publication).navigate, 'music')
  assert.equal(close(covered, 'music-1', 2, { pages: ['home'], home: 'home' }).navigate, 'home')
})

test('the first touch wakes the screen saver and goes no further', () => {
  const asleep = raise(emptyCovers, saver, 'kitchen', 0).state
  const woken = wake(asleep, 1, publication)
  assert.equal(woken.consumed, true)
  assert.equal(woken.navigate, 'kitchen')
  const covered = raise(emptyCovers, music(1), 'kitchen', 1).state
  assert.equal(wake(covered, 2, publication).consumed, false)
})

test('a publication change keeps a showing screen saver unless it was removed', () => {
  const asleep = raise(emptyCovers, saver, 'kitchen', 0).state
  assert.equal(showing(republished(asleep, true, 1, publication)), 'saver')
  const gone = republished(asleep, false, 1, { pages: ['home'], home: 'home' })
  assert.equal(showing(gone), undefined)
  assert.equal(gone.navigate, 'home')
})

test('smart rotate and events feed the same precedence (HAK-264)', () => {
  const pub = { pages: ['home', 'music', 'agenda'], home: 'home' }
  const smart = smartRotateSignal({ navigationId: 'n1', pageId: 'music', expiresAt: new Date(60_000).toISOString(), signal: 'mediaPlaying' }, 0)
  let effect = raise(emptyCovers, smart, 'home', 0)
  assert.equal(effect.navigate, 'music')
  // An alarm outranks a showing cover, which waits; the alarm's plain cover has no rotate page.
  const cover = eventSignal({ id: 'e1', at: new Date(1000).toISOString(), dedupe: 'media.playing:a', reaction: 'cover', urgency: 'normal' })
  effect = raise(effect.state, cover, 'music', 1000)
  assert.equal(effect.state.showing.id, 'e1')
  const alarm = eventSignal({ id: 'e2', at: new Date(2000).toISOString(), dedupe: 'safety.smoke:hall', reaction: 'cover', urgency: 'critical', page: 'agenda' })
  assert.equal(alarm.rank, 'critical')
  assert.equal(alarm.page, undefined)
  effect = raise(effect.state, alarm, 'music', 2000)
  assert.equal(effect.state.showing.id, 'e2')
  assert.equal(effect.state.waiting[0].id, 'e1')
  effect = close(effect.state, 'e2', 3000, pub)
  assert.equal(effect.state.showing.id, 'e1', 'the cover shows again once the alarm ends')
  // A rotate reaction is a rotate to the page that shows the resource.
  const rotate = eventSignal({ id: 'e3', at: new Date(0).toISOString(), dedupe: 'media.playing:b', reaction: 'rotate', urgency: 'normal', page: 'music' })
  assert.deepEqual([rotate.rank, rotate.page], ['rotate', 'music'])
})
