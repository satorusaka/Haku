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
  'packages/contracts/test/widget.test.mjs',
  'packages/contracts/test/widget-history.test.mjs',
  'packages/contracts/test/widget-chart.test.mjs',
  'packages/contracts/test/widget-calendar.test.mjs',
  'packages/contracts/test/widget-readouts.test.mjs',
  'packages/contracts/test/widget-covers.test.mjs',
  'packages/contracts/test/widget-fans.test.mjs',
  'packages/contracts/test/widget-media.test.mjs',
  'packages/contracts/test/widget-preview.test.mjs',
  'packages/renderer-react/test/chart-geometry.test.mjs',
  'packages/renderer-react/test/chart-text.test.mjs',
  'packages/renderer-react/test/glide-math.test.mjs',
  'packages/renderer-react/test/motion-tokens.test.mjs',
  'packages/sdk/test/widgets.test.mjs',
  'packages/renderer-react/test/widget-layout.test.mjs',
  'packages/renderer-react/test/widget-ui.test.mjs',
  'packages/renderer-react/test/widget-concentric.test.mjs',
  'packages/renderer-react/test/capsule.test.mjs',
  'packages/renderer-react/test/widget-drawer.test.mjs',
  'packages/renderer-react/test/widget-choice.test.mjs',
  'packages/renderer-react/test/widget-preview.test.mjs',
  'packages/renderer-react/test/widget-skeleton.test.mjs',
  'packages/browser/test/widget-report-cache.test.mjs',
  'apps/server/test/widget-measurement.test.mjs',
  'packages/contracts/test/widget-production.test.mjs',
  'apps/server/test/widget-builtins.test.mjs',
  'dev/widgets/stack.test.mjs',
])
run(node, ['dev/widgets/consumer.mjs'])
console.log('\nRunning the development API tests with WIDGET_LAB_POSTGRES_TEST=1')
run(node, ['--test', 'apps/server/test/widget-lab.test.mjs'], { ...process.env, WIDGET_LAB_POSTGRES_TEST: '1' })
run(node, ['packages/renderer-react/visual/widget-materials.mjs'])
run(node, ['packages/renderer-react/visual/widget-layout.mjs'])
run(node, ['packages/renderer-react/visual/widget-scene-stress.mjs'])
run(node, ['packages/renderer-react/visual/widget-charts.mjs'])
run(node, ['packages/renderer-react/visual/widget-tile-states.mjs'])
run(node, ['packages/renderer-react/visual/widget-capsules.mjs'])
run(node, ['packages/renderer-react/visual/widget-concentric.mjs'])
run(node, ['packages/renderer-react/visual/widget-motion.mjs'])
run(node, ['packages/renderer-react/visual/widget-motion-edges.mjs'])
run(node, ['packages/renderer-react/visual/widget-resize.mjs'])
run(node, ['packages/renderer-react/visual/widget-late-covers.mjs'])
run(node, ['packages/renderer-react/visual/widget-up-next.mjs'])
run(node, ['packages/renderer-react/visual/widget-calendar.mjs'])
run(node, ['dev/widgets/e2e.mjs'])
run(node, ['dev/widgets/catalog.mjs'])
run(node, ['dev/widgets/skeletons.mjs'])
run(node, ['dev/widgets/gallery.mjs'])
