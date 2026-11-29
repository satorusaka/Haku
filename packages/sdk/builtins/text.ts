import { defineWidget, setting, Text, Title, VStack } from '../src/index.ts'

const note = VStack([Title(setting('title')), Text(setting('body'))])

export default defineWidget({
  key: 'haku.text', release: '2.0.0', title: 'Text',
  settings: { label: 'Text', title: 'Note', body: 'A short message for everyone who uses this display.' },
  layouts: { '2x2': note, '4x2': note, '2x1': Title(setting('title')) },
})
