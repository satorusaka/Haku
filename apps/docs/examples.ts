import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { versionOfFile } from './file-links.ts'
import { examplesOf } from './scripts/versions.ts'

type Node = { type: string; meta?: string | null; children?: Node[]; data?: unknown }
type Sizes = Record<string, { width: number; height: number }>

/** Puts the picture of a widget above its code, for a block with `example="name"`. packages/sdk/scripts/docs/draw.mjs draws them. */
export function examplePictures() {
  return (tree: Node, page: { path: string }) => {
    const { url, folder } = examplesOf(versionOfFile(page.path).version)
    let sizes: Sizes | undefined
    const visit = (node: Node) => {
      if (!node.children) return
      node.children = node.children.flatMap(child => {
        visit(child)
        const name = child.type === 'code' ? child.meta?.match(/\bexample="([^"]+)"/)?.[1] : undefined
        return name ? [picture(name, url, sizes ??= JSON.parse(readFileSync(join(folder, 'examples.json'), 'utf8')) as Sizes), child] : [child]
      })
    }
    visit(tree)
  }
}

function picture(name: string, url: string, sizes: Sizes): Node {
  const size = sizes[name]
  if (!size) throw Error(`There is no picture of the example ${name}. Run packages/sdk/scripts/docs/draw.mjs.`)
  const image = (theme: string): Node => ({
    type: 'examplePicture', children: [],
    data: { hName: 'img', hProperties: { src: `${url}/${name}-${theme}.webp`, width: size.width, height: size.height, alt: 'What this code draws', loading: 'lazy', className: [`example-${theme}`] } },
  })
  return { type: 'examplePicture', data: { hName: 'div', hProperties: { className: ['example'] } }, children: [image('light'), image('dark')] }
}
