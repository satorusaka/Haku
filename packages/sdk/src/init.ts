// `haku init`: starts a new extension from the sample the getting started guide explains, examples/air-quality.
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { extensionLabelSchema, extensionRepositorySchema } from '@haku/contracts'
import { oldestHaku } from '@haku/extension-host/haku-version'
import { ExtensionProblem } from './release-files.ts'
import { sdkVersion } from './version.ts'

/** The sample's files by path, and the versions of the tools it needs. */
export type Template = { files: Record<string, string>; scripts: Record<string, string>; tools: Record<string, string> }

const sampleFiles = ['haku.config.ts', 'tsconfig.json', 'src/tsconfig.json', 'src/module.ts', 'src/widget.ts', 'test/module.test.ts']

/** Reads the template from the checked-out sample. The compiled package ships it as template.json. */
export function readTemplate(): Template {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8')
  const { scripts } = JSON.parse(read('examples/air-quality/package.json')) as Pick<Template, 'scripts'>
  const { devDependencies } = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> }
  return {
    files: Object.fromEntries(sampleFiles.map(name => [name, read(`examples/air-quality/${name}`)])), scripts,
    tools: Object.fromEntries(['typescript', '@types/node'].map(name => [name, `^${devDependencies[name]}`])),
  }
}

function template() {
  const packed = new URL('./template.json', import.meta.url)
  return existsSync(packed) ? JSON.parse(readFileSync(packed, 'utf8')) as Template : readTemplate()
}

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Such as "Bus times" for haku-bus-times. */
function titleFor(folder: string) {
  const name = words(folder).replace(/^haku-(?=.)/, '').replaceAll('-', ' ') || 'my extension'
  return name[0]!.toUpperCase() + name.slice(1)
}

/** Such as example.bus-times for example/haku-bus-times. Only Haku's own extensions may start with haku. */
export function extensionId(repository: string) {
  const [owner = '', name = ''] = repository.split('/')
  const id = `${words(owner)}.${words(name).replace(/^haku-(?=.)/, '') || 'extension'}`
  return /^haku[.-]/.test(id) ? `my.${id}` : id
}

/** What a coding agent needs to know. The guide it points at is the one for the installed SDK. */
const agents = (title: string) => `# ${title}

An extension for Haku smart displays, made with haku-sdk.

- The guide and the reference are in \`node_modules/haku-sdk/docs\`. Start at \`index.md\`.
- \`npm run check\` checks the types and the extension, and \`npm test\` runs the module's tests.
- \`npx haku build\` writes \`haku-extension.json\` and \`release/\`. Don't edit those by hand.
`

/** The new extension's files, by path. */
export function starterFiles({ title, repository }: { title: string; repository: string }) {
  const { files, scripts, tools } = template()
  const id = extensionId(repository)
  const quoted = (text: string) => `'${text.replace(/[\\']/g, '\\$&')}'`
  const replace = (path: string, from: string | RegExp, to: string) => {
    if (files[path]!.search(from) < 0) throw Error(`The sample's ${path} no longer has ${from}.`)
    files[path] = files[path]!.replace(from, () => to)
  }
  replace('haku.config.ts', "'demo.air-quality'", quoted(id))
  replace('haku.config.ts', "title: 'Air quality'", `title: ${quoted(title)}`)
  replace('haku.config.ts', "'demo/haku-air-quality'", quoted(repository))
  replace('haku.config.ts', /haku: '[^']*'/, `haku: '${oldestHaku}'`)
  replace('src/widget.ts', "'demo.air-quality.level'", quoted(`${id}.level`))
  return {
    ...files,
    'package.json': `${JSON.stringify({
      name: words(repository.split('/')[1]!) || 'haku-extension', private: true, type: 'module', scripts,
      devDependencies: { ...tools, 'haku-sdk': `^${sdkVersion}` },
    }, null, 2)}\n`,
    'AGENTS.md': agents(title),
    '.gitignore': 'node_modules/\n*.haku\nsettings.json\n',
  }
}

const answers = {
  name: { question: 'Name', schema: extensionLabelSchema, wrong: 'Give the extension a name of up to 120 characters, such as Bus times.' },
  repository: { question: 'GitHub repository (owner/name)', schema: extensionRepositorySchema, wrong: 'Name the GitHub repository people will install it from, such as example/haku-bus-times.' },
}

/** Asks for what the options leave out, then writes the files. Changes nothing when a file is already there. */
export async function init(folder: string | undefined, given: { name?: string; repository?: string }, out: (line: string) => void) {
  if (!folder) throw new ExtensionProblem(['Name a folder for the extension, such as haku init my-extension. Use . for the current one.'])
  const root = resolve(folder)
  const taken = (paths: string[]) => paths.filter(path => existsSync(join(root, path)))
  if (taken(['haku.config.ts']).length) throw new ExtensionProblem([`${folder} already has an extension: it has a haku.config.ts.`])

  const terminal = process.stdin.isTTY && process.stdout.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : undefined
  async function ask(name: keyof typeof answers, suggested?: string) {
    const { question, schema, wrong } = answers[name]
    // GitHub shows a repository as it was typed, and Haku keeps it in lower case.
    const read = (text: string) => schema.safeParse(name === 'repository' ? text.trim().toLowerCase().replace(/^https:\/\/github\.com\//, '').replace(/(\.git|\/)$/, '') : text.trim())
    const option = given[name]
    if (option !== undefined || !terminal) {
      const parsed = read(option ?? suggested ?? '')
      if (!parsed.success) throw new ExtensionProblem([`--${name}: ${wrong}`])
      return parsed.data
    }
    for (;;) {
      const parsed = read(await terminal.question(`${question}${suggested ? ` [${suggested}]` : ''}: `) || suggested || '')
      if (parsed.success) return parsed.data
      out(`  ${wrong}`)
    }
  }
  let files: Record<string, string>
  let title: string
  try {
    title = await ask('name', titleFor(basename(root)))
    files = starterFiles({ title, repository: await ask('repository') })
  } finally { terminal?.close() }

  const existing = taken(Object.keys(files))
  if (existing.length) throw new ExtensionProblem(existing.map(path => `${join(folder, path)} is already there. Nothing was written.`))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), text)
  }
  out(`✓ Made ${title} in ${root}`)
  out('  It shows the air quality around the home. Change it into your own.\n')
  if (root !== process.cwd()) out(`  cd ${/\s/.test(folder) ? JSON.stringify(folder) : folder}`)
  out('  npm install')
  out('  npm run preview    See its widget in a browser')
  out('  npm test           Test its module')
  out('  npx haku pack      Make a file to try on your own Haku')
}
