import test from 'node:test'
import assert from 'node:assert/strict'
import { giveOf, offerAttributes, drawsModifiers } from '../src/widgets/offered.ts'
import { validateManifest } from '@haku/contracts/widgets'
import { widget, text, label, value, icon, stack, modify, padding, frame, fixedSize, layoutPriority, scaleToFill } from 'haku-sdk/widgets'

const name = text({ ref: 'name' }, 'title')
const row = (...children) => stack({ axis: 'horizontal' }, ...children)

test('doc 37: names give way first, then the author\'s own words and units; icons and plain numbers keep their width', () => {
  assert.equal(giveOf(name), 0)
  assert.equal(giveOf(label('Off')), 1)
  assert.equal(giveOf(value({ ref: 'level' }, { unit: '%' })), 1)
  assert.equal(giveOf(value({ ref: 'start' }, { format: 'day' })), 0)
  assert.equal(giveOf(value({ ref: 'level' })), undefined)
  assert.equal(giveOf(icon('lightbulb')), undefined)
})

test('doc 37: a stack gives way as the first thing inside it, and its wrappers with it', () => {
  assert.equal(giveOf(row(icon('lightbulb'), name)), 0)
  assert.equal(giveOf(row(icon('lightbulb'), label('On'))), 1)
  assert.equal(giveOf(row(icon('lightbulb'), value({ ref: 'level' }))), undefined)
  assert.deepEqual(offerAttributes(modify(row(icon('lightbulb'), name), padding(4))), { 'data-give': 0 })
})

test('doc 37: layoutPriority and fixedSize steer a node, a set width or a picture keeps its own size', () => {
  assert.equal(giveOf(modify(name, layoutPriority(2))), 2)
  assert.equal(giveOf(modify(icon('lightbulb'), layoutPriority(2))), undefined)
  assert.deepEqual(offerAttributes(modify(name, fixedSize())), { 'data-fixed': true })
  assert.equal(giveOf(modify(name, frame({ width: 80 }))), undefined)
  assert.equal(giveOf(modify(name, frame({ width: 'fill' }))), 0)
  assert.equal(giveOf({ ...row(name, label('·')), priority: 'optional' }), undefined)
  assert.equal(drawsModifiers(modify(name, fixedSize(), layoutPriority(1))), false)
  assert.equal(drawsModifiers(modify(name, padding(4), fixedSize())), true)
})

test('doc 37: layoutPriority is a whole number from -3 to 3, and may follow scaleToFill', () => {
  const check = root => validateManifest(widget('demo.offered', '1.0.0', 'Offered', [], { '2x1': root })).filter(x => x.severity === 'error').map(x => x.code)
  const words = label('Living room')
  assert.deepEqual(check(modify(words, layoutPriority(3))), [])
  assert.notDeepEqual(check(modify(words, layoutPriority(4))), [])
  assert.notDeepEqual(check(modify(words, layoutPriority(0.5))), [])
  assert.deepEqual(check(modify(words, scaleToFill(), fixedSize())), [])
})
