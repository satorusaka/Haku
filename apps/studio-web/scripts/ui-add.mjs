// Adds shadcn/ui (Base UI) components through the pinned CLI, then points their `cn` import at
// Haku's own helper. The upstream registry currently emits `import { cn } from "cn"` and lists an
// npm package called `cn` as a dependency; Studio must not depend on it.
// Usage: npm run ui:add -w @haku/studio-web -- button dialog …
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const components = process.argv.slice(2)
if (components.length === 0) throw new Error('Name at least one component to add.')

execFileSync('npx', ['-y', 'shadcn@4.23.0', 'add', ...components, '--yes'], { cwd: app, stdio: 'inherit' })

const ui = new URL('../src/components/ui/', import.meta.url)
for (const file of readdirSync(ui)) {
  const path = new URL(file, ui)
  const source = readFileSync(path, 'utf8')
  const fixed = source.replace(/from ["']cn["']/g, 'from "@/lib/utils"')
  if (fixed !== source) writeFileSync(path, fixed)
}

const pkgPath = new URL('../package.json', import.meta.url)
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
if (pkg.dependencies?.cn) {
  execFileSync('npm', ['uninstall', '-w', '@haku/studio-web', 'cn'], { cwd: fileURLToPath(new URL('../../..', import.meta.url)), stdio: 'inherit' })
}
