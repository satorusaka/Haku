// Compiles every TypeScript block of the guide the way an author's project would, and loads the widgets it shows.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { standardRegistry, validateManifest } from '@haku/contracts/widgets'
import { preview } from '../../src/widgets/index.ts'
import { codeBlocks, guideExamples, guidePages } from './pages.mjs'
import { capabilities, samples } from './samples.mjs'

const modules = fileURLToPath(new URL('../../../../node_modules', import.meta.url))
const options = {
  target: 'ES2023', module: 'NodeNext', allowImportingTsExtensions: true, erasableSyntaxOnly: true, strict: true, noEmit: true, skipLibCheck: true,
}

async function project() {
  const folder = await mkdtemp(join(tmpdir(), 'haku-guide-'))
  await symlink(modules, join(folder, 'node_modules'))
  await writeFile(join(folder, 'package.json'), '{"type":"module"}')
  return folder
}

/** What TypeScript says about the guide's code, or an empty string. A block without an import is part of a file, so it isn't compiled. */
export async function typeProblems() {
  const folder = await project()
  try {
    // Modules get the sandbox's globals, and everything else Node's, as `haku init` sets a project up.
    for (const [name, compilerOptions] of [['module', { ...options, lib: ['ES2023'], types: ['haku-sdk/sandbox'] }], ['node', { ...options, lib: ['ES2023', 'DOM', 'ESNext.Disposable'], types: ['node'] }]]) {
      await mkdir(join(folder, name, 'src'), { recursive: true })
      await writeFile(join(folder, name, 'tsconfig.json'), JSON.stringify({ compilerOptions, include: ['.'] }))
    }
    await writeFile(join(folder, 'node/src/widget.ts'), "import { icon, widget } from 'haku-sdk/widgets'\nexport default widget('demo.stub', '1.0.0', 'Stub', [], { '1x1': icon('air') })\n")
    for (const [page, text] of await guidePages()) {
      for (const [index, { language, code }] of codeBlocks(text).entries()) {
        if (language !== 'ts' || !/^import /m.test(code)) continue
        const sandboxed = code.includes("'haku-sdk/runtime'")
        await writeFile(join(folder, sandboxed ? 'module' : 'node', `${page.replace(/\W+/g, '-')}-${index + 1}.ts`), code)
      }
    }
    const tsc = join(modules, 'typescript/bin/tsc')
    const run = name => promisify(execFile)(process.execPath, [tsc, '-p', join(folder, name)]).then(() => '', ({ stdout }) => stdout)
    return (await Promise.all(['module', 'node'].map(run))).join('').replaceAll(folder + '/', '')
  } finally { await rm(folder, { recursive: true, force: true }) }
}

/** What the guide's widgets read: Haku's capabilities, and the made-up extensions' own. */
export const registry = { ...standardRegistry, ...Object.fromEntries(capabilities.map(definition => [definition.name, definition])) }

/** The guide's widgets, each with the made-up data its picture shows. */
export async function loadExamples() {
  const folder = await project()
  try {
    return await Promise.all((await guideExamples()).map(async example => {
      const file = join(folder, `${example.name}.ts`)
      await writeFile(file, example.code)
      const { default: manifest } = await import(pathToFileURL(file).href)
      const sample = samples[example.name]
      if (!sample) throw Error(`Add data for the example ${example.name} to samples.mjs.`)
      const shown = preview(manifest, sample)
      return { ...example, manifest: shown, problems: validateManifest(shown, registry), digest: digest(example) }
    }))
  } finally { await rm(folder, { recursive: true, force: true }) }
}

/** Changes when the example's code, its sizes or its made-up data do, so a test can tell an old picture. */
export const digest = ({ name, sizes, code }) => createHash('sha256').update(JSON.stringify([sizes, code, samples[name]])).digest('hex').slice(0, 16)
