import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkEnvironment } from './stack.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
checkEnvironment(process.env)

function run(command, args, env = process.env) {
  console.log('\n> ' + [command, ...args].join(' '))
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) throw new Error(`Verification command interrupted by ${result.signal}`)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const node = process.execPath
run('npm', ['run', 'typecheck'])
run(node, ['--test',
  'packages/contracts/test/widget-v3.test.mjs',
  'packages/contracts/test/widget-v3-history.test.mjs',
  'packages/contracts/test/widget-v3-chart.test.mjs',
  'packages/contracts/test/widget-v3-calendar.test.mjs',
  'packages/contracts/test/widget-v3-readouts.test.mjs',
  'packages/contracts/test/widget-v3-covers.test.mjs',
  'packages/contracts/test/widget-v3-fans.test.mjs',
  'packages/contracts/test/widget-v3-media.test.mjs',
  'packages/contracts/test/widget-v3-preview.test.mjs',
  'packages/renderer-react/test/chart-geometry.test.mjs',
  'packages/renderer-react/test/chart-text.test.mjs',
  'packages/renderer-react/test/glide-math.test.mjs',
  'packages/renderer-react/test/motion-tokens.test.mjs',
  'packages/sdk/test/v3.test.mjs',
  'packages/renderer-react/test/v3-layout.test.mjs',
  'packages/renderer-react/test/v3-ui.test.mjs',
  'packages/renderer-react/test/v3-concentric.test.mjs',
  'packages/renderer-react/test/capsule.test.mjs',
  'packages/renderer-react/test/v3-drawer.test.mjs',
  'packages/renderer-react/test/v3-choice.test.mjs',
  'packages/renderer-react/test/v3-preview.test.mjs',
  'packages/renderer-react/test/v3-skeleton.test.mjs',
  'packages/browser/test/v3-report-cache.test.mjs',
  'apps/server/test/v3-measurement.test.mjs',
  'packages/contracts/test/widget-v3-production.test.mjs',
  'apps/server/test/v3-builtins.test.mjs',
  'dev/v3/stack.test.mjs',
])
run(node, ['dev/v3/consumer.mjs'])
console.log('\nRunning the development API tests with V3_POSTGRES_TEST=1')
run(node, ['--test', 'apps/server/test/v3-development.test.mjs'], { ...process.env, V3_POSTGRES_TEST: '1' })
run(node, ['packages/renderer-react/visual/v3-materials.mjs'])
run(node, ['packages/renderer-react/visual/v3-layout.mjs'])
run(node, ['packages/renderer-react/visual/v3-scene-stress.mjs'])
run(node, ['packages/renderer-react/visual/v3-charts.mjs'])
run(node, ['packages/renderer-react/visual/v3-tile-states.mjs'])
run(node, ['packages/renderer-react/visual/v3-capsules.mjs'])
run(node, ['packages/renderer-react/visual/v3-concentric.mjs'])
run(node, ['packages/renderer-react/visual/v3-motion.mjs'])
run(node, ['packages/renderer-react/visual/v3-motion-edges.mjs'])
run(node, ['packages/renderer-react/visual/v3-late-covers.mjs'])
run(node, ['packages/renderer-react/visual/v3-up-next.mjs'])
run(node, ['packages/renderer-react/visual/v3-calendar.mjs'])
run(node, ['dev/v3/e2e.mjs'])
run(node, ['dev/v3/catalog.mjs'])
run(node, ['dev/v3/skeletons.mjs'])
run(node, ['dev/v3/gallery.mjs'])
