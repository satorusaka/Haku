// Test-only module hooks: Node strips TypeScript from .ts but not .tsx, so .tsx sources are compiled with esbuild here.
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

export async function load(url, context, next) {
  if (!url.endsWith('.tsx')) return next(url, context)
  const source = await readFile(new URL(url), 'utf8')
  const { code } = await transform(source, { loader: 'tsx', jsx: 'automatic', format: 'esm', sourcefile: url })
  return { format: 'module', source: code, shortCircuit: true }
}
