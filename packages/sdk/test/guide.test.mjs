// The author's guide in apps/docs/content/extend: its code works, and its reference says what the SDK does.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'
import { loadExamples, typeProblems } from '../scripts/docs/check.mjs'
import { guidePages, packagedPages, pictures } from '../scripts/docs/pages.mjs'
import { referencePages } from '../scripts/docs/reference.mjs'

test('the code in the guide compiles as an author would compile it', async () => {
  assert.equal(await typeProblems(), '')
})

test('Haku accepts the widgets in the guide, and their pictures show the code above them', async () => {
  const drawn = JSON.parse(await readFile(`${pictures}examples.json`, 'utf8'))
  const examples = await loadExamples()
  for (const { page, name, problems, digest } of examples) {
    assert.deepEqual(problems, [], `${page}: ${name}`)
    assert.equal(drawn[name]?.digest, digest, `The picture of ${name} is old. Run node packages/sdk/scripts/docs/draw.mjs.`)
    for (const theme of ['light', 'dark']) assert.ok(existsSync(`${pictures}${name}-${theme}.webp`), `${name}-${theme}.webp`)
  }
  assert.deepEqual(Object.keys(drawn), examples.map(({ name }) => name).sort())
})

test('the reference is up to date with the SDK', async () => {
  const pages = await guidePages()
  for (const [path, text] of referencePages()) assert.ok(pages.get(path) === text, `${path} is out of date. Run node packages/sdk/scripts/docs/reference.mjs.`)
})

test('the commands page has every command and option', async () => {
  const cli = fileURLToPath(new URL('../src/cli/main.ts', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [cli, 'help'])
  const page = (await guidePages()).get('reference/commands.md')
  const commands = [...stdout.matchAll(/^ {2}haku (\w+)/gm)].map(([, name]) => name)
  assert.ok(commands.length > 5)
  for (const name of commands) assert.match(page, new RegExp(`^## haku ${name}$`, 'm'))
  const options = new Set([...stdout.matchAll(/--[a-z]+/g)].map(([name]) => name))
  for (const name of options) assert.ok(page.includes(`| \`${name}\` |`), `${name} is missing.`)
})

test('the package gets the guide with links that work outside this repository', async () => {
  const pages = await packagedPages()
  assert.ok(pages.has('index.md') && pages.has('reference/widgets.md'))
  for (const [path, text] of pages) assert.doesNotMatch(text, /\]\((?:\.\.\/){3,}/, path)
  assert.match(pages.get('make-an-extension.md'), /\(https:\/\/github\.com\/satorusaka\/Haku\/tree\/main\/examples\/air-quality\)/)
})
