import { defineWidget, setting, text, Text, Title, VStack } from '../src/index.ts'

const note = VStack([Title(setting('title')), Text(setting('body'))])

export default defineWidget({
  key: 'haku.text', release: '2.0.1', title: 'Text',
  settings: {
    label: text('Name', 'Text'), title: text('Title', 'Note'),
    body: text('Body', 'A short message for everyone who uses this display.', { multiline: true, maxLength: 512 }),
  },
  layouts: { '2x2': note, '4x2': note, '2x1': Title(setting('title')) },
})
