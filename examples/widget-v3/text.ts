import { preview, setting, stack, text, textSetting, widget } from '@haku/sdk/v3'
import { moment } from './samples.ts'
import type { V3Node } from '@haku/sdk/v3'

// Text (HAK-309): a short note the Owner writes, such as wifi details for guests. A title over the body at 2×2 and
// 4×2, and the title alone at 2×1. It reads no device.
const settings = {
  label: textSetting('Name', 'Text'),
  title: textSetting('Title', 'Note'),
  body: textSetting('Body', 'A short message for everyone who uses this display.', { multiline: true, maxLength: 512 }),
}
const title = (size = 16): V3Node => ({ ...text(setting(settings, 'title'), 'title', { size, weight: 'medium', lines: 1, leading: 'normal' }), level: 'primary' }) as V3Node
// The body wraps to six lines, what a two-row tile holds under the title; a longer note ends with an ellipsis.
const note = stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 8, fill: true },
  title(), { ...text(setting(settings, 'body'), 'body', { size: 14, weight: 'regular', lines: 6, leading: 'normal' }), level: 'secondary' } as V3Node)

const base = widget('demo.text', '1.0.0', 'Text', [], {
  '2x2': note, '4x2': note,
  // One-row tiles set the title at 14, as v2's thin tiles.
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'start', fill: true }, title(14)),
}, settings)

// Made-up sample text for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { title: 'Bins tonight', body: 'Recycling goes out on Sunday evening. Leave the green bin by the gate.' } })
