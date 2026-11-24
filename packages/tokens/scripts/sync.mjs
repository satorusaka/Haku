// Copies the generated handoff tokens into this package. The handoff copy is canonical;
// regenerate it from Sketch with docs/design/handoff/source/generate_tokens.py first.
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const handoff = new URL('../../../docs/design/handoff/', import.meta.url)
const here = new URL('../', import.meta.url)
for (const file of ['tokens.css', 'tokens.json']) {
  copyFileSync(fileURLToPath(new URL(file, handoff)), fileURLToPath(new URL(file, here)))
  console.log('synced', file)
}
