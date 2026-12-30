// Compiles the server and the packages it runs to JavaScript, for the image: node compile.mjs <folder>. Node's
// TypeScript compiler takes about 20 MB in every process that loads it. Every file keeps its place and its line numbers.
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
if (!process.argv[2]) throw new Error('Name the folder to write to.')
const output = resolve(process.argv[2])

for (const workspace of ['apps/server', 'packages/contracts', 'packages/extension-host']) {
  const manifest = JSON.parse(await readFile(join(root, workspace, 'package.json'), 'utf8'))
  await mkdir(join(output, workspace), { recursive: true })
  await writeFile(join(output, workspace, 'package.json'), JSON.stringify(manifest, null, 2).replaceAll('.ts"', '.js"') + '\n')
  for (const item of await readdir(join(root, workspace, 'src'), { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue
    const source = join(item.parentPath, item.name)
    const target = join(output, source.slice(root.length))
    await mkdir(dirname(target), { recursive: true })
    if (!item.name.endsWith('.ts')) await copyFile(source, target)
    else await writeFile(target.replace(/\.ts$/, '.js'), stripTypeScriptTypes(await readFile(source, 'utf8')).replace(/(['"])(\.\.?\/[^'"\n]*)\.ts\1/g, '$1$2.js$1'))
  }
}
