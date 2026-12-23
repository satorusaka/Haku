import assert from 'node:assert/strict'
import test from 'node:test'
import { validateManifest } from '../src/widgets/index.ts'
import readout from '../../../examples/widgets/readout.ts'
import status from '../../../examples/widgets/status.ts'
import note from '../../../examples/widgets/text.ts'

test('Readout, Status and Text keep v2 footprints, now in ranges (doc 36), and validate as packages (HAK-309)', () => {
  for (const [widget, footprints] of [[readout, ['1x1', '2x1..4x1', '2x2', '3x2..6x4']], [status, ['1x1', '2x1..4x1', '2x2', '3x2..6x4']], [note, ['2x2..8x2', '2x3..8x6', '2x1..6x1']]]) {
    assert.deepEqual(validateManifest(widget), [], widget.key)
    assert.deepEqual(widget.layouts.map(layout => layout.footprint), footprints)
  }
  // Status is lit while its sensor is active, at every size.
  assert.ok(status.layouts.every(layout => layout.lit?.when?.[0]?.equals === true))
  // Text's body is a multiline setting that wraps to six lines; nine lines is past the limit.
  assert.equal(note.settings.body.multiline, true)
  const body = note.layouts[0].root.children[1]
  assert.equal(body.typography.lines, 6)
  const tooMany = structuredClone(note)
  tooMany.layouts[0].root.children[1].typography.lines = 9
  assert.equal(validateManifest(tooMany)[0]?.code, 'INVALID_SHAPE')
})
