import { preview, setting, stack, text, textSetting, widget } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetNode } from 'haku-sdk/widgets'

// Text (HAK-309): a short note the Owner writes, such as wifi details for guests. A title over the body on two rows
// and more, and the title alone on one row. It reads no device.
const settings = {
  label: textSetting('Name', 'Text'),
  title: textSetting('Title', 'Note'),
  body: textSetting('Body', 'A short message for everyone who uses this display.', { multiline: true, maxLength: 512 }),
}
const title = (size = 16): WidgetNode => ({ ...text(setting(settings, 'title'), 'title', { size, weight: 'medium', lines: 1, leading: 'normal' }), level: 'primary' }) as WidgetNode
// The body wraps to six lines, what a two-row tile holds under the title; a longer note ends with an ellipsis.
const note = (lines: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 8, fill: true },
  title(), { ...text(setting(settings, 'body'), 'body', { size: 14, weight: 'regular', lines, leading: 'normal' }), level: 'secondary' } as WidgetNode)

const base = widget('demo.text', '1.0.0', 'Text', [], {
  // Two rows, 2 to 8 wide (doc 36): six lines of body. Taller tiles take eight, the most a note wraps to.
  '2x2, 3x2, 4x2, 5x2, 6x2': note(6), '2x3, 3x3, 4x3, 2x4, 3x4, 4x4': note(8),
  // One-row tiles set the title at 14, as v2's thin tiles.
  '2x1, 3x1, 4x1': stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, title(14)),
}, settings)

// Made-up sample text for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { title: 'Bins tonight', body: 'Recycling goes out on Sunday evening. Leave the green bin by the gate.' } })
