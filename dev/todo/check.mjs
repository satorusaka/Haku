// Validates the trial widgets against the real widget rules.
import { validateManifest } from '../../packages/contracts/src/widgets/index.ts'
import { handwritten, page, pills, registry } from './widgets.ts'
for (const w of [handwritten, pills, page]) {
  const found = validateManifest(w, registry)
  console.log(w.key, found.length ? found.slice(0, 8) : 'valid')
  if (found.some(x => x.severity === 'error')) process.exitCode = 1
}
