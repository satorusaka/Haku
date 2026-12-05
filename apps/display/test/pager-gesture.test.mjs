import assert from 'node:assert/strict'
import { test } from 'node:test'
import { releaseStep, releaseVelocity } from '../src/pager-gesture.ts'

test('a quick flick advances a page however short it is', () => {
  assert.equal(releaseStep({ dx: -40, velocity: -0.6, width: 800 }), 1)
  assert.equal(releaseStep({ dx: 40, velocity: 0.6, width: 800 }), -1)
})

test('a slow, short drag snaps back', () => {
  assert.equal(releaseStep({ dx: -60, velocity: -0.05, width: 800 }), 0)
})

test('a slow drag past the threshold advances, as it always has', () => {
  assert.equal(releaseStep({ dx: -130, velocity: -0.1, width: 800 }), 1)
  // On a narrow screen the threshold is 18% of the width.
  assert.equal(releaseStep({ dx: -90, velocity: -0.1, width: 480 }), 1)
})

test('a quick reversal snaps back, however far the drag went', () => {
  assert.equal(releaseStep({ dx: -200, velocity: 0.5, width: 800 }), 0)
})

test('a tap that wobbled is not a flick', () => {
  assert.equal(releaseStep({ dx: 10, velocity: 0.9, width: 800 }), 0)
})

test('velocity is over the last 100 ms of samples, in px per ms', () => {
  assert.equal(releaseVelocity([{ x: 0, t: 0 }, { x: -40, t: 80 }]), -0.5)
  // An old pause doesn't dilute a flick at the end.
  assert.equal(releaseVelocity([{ x: 0, t: 0 }, { x: 0, t: 500 }, { x: -50, t: 550 }]), -1)
})

test('a gesture with no time between its samples still has a finite velocity', () => {
  assert.equal(releaseVelocity([{ x: 0, t: 0 }, { x: -40, t: 0 }]), -5)
  assert.equal(releaseVelocity([{ x: 0, t: 0 }]), 0)
  assert.equal(releaseVelocity([]), 0)
})

test('a release a moment after the last move keeps the flick; a long hold before release does not', () => {
  const samples = [{ x: 400, t: 545 }, { x: 380, t: 549 }, { x: 360, t: 601 }]
  // Released 49 ms after the last move, where it was: still a flick to the left.
  assert.ok(releaseVelocity(samples, 650) <= -0.35)
  // Held still for 150 ms first: no speed left.
  assert.equal(releaseVelocity(samples, 751), 0)
})

test('a swipe that starts while a page still slides: a flick carries on from the page it was going to', async () => {
  const { releaseTarget } = await import('../src/pager-gesture.ts')
  // Sliding to page 1, still 530 px short of it, then flicked left again: page 2.
  assert.equal(releaseTarget({ position: 1, total: 530, fingerDx: -70, velocity: -2, width: 800 }), 2)
  // Flicked back the other way: the page it came from.
  assert.equal(releaseTarget({ position: 1, total: 530, fingerDx: 70, velocity: 2, width: 800 }), 0)
  // Let go slowly: whichever page is nearest.
  assert.equal(releaseTarget({ position: 1, total: 530, fingerDx: -40, velocity: -0.05, width: 800 }), 0)
  assert.equal(releaseTarget({ position: 1, total: 200, fingerDx: -40, velocity: -0.05, width: 800 }), 1)
})

test('a swipe from rest goes by the release rule', async () => {
  const { releaseTarget } = await import('../src/pager-gesture.ts')
  assert.equal(releaseTarget({ position: 1, total: -40, fingerDx: -40, velocity: -0.6, width: 800 }), 2)
  assert.equal(releaseTarget({ position: 1, total: -60, fingerDx: -60, velocity: -0.05, width: 800 }), 1)
})
