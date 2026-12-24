import examples from './public/examples/examples.json' with { type: 'json' }

type Node = { type: string; meta?: string | null; children?: Node[]; data?: unknown }

/** Puts the picture of a widget above its code, for a block with `example="name"`. packages/sdk/scripts/docs/draw.mjs draws them. */
export function examplePictures() {
  return (tree: Node) => {
    const visit = (node: Node) => {
      if (!node.children) return
      node.children = node.children.flatMap(child => {
        visit(child)
        const name = child.type === 'code' ? child.meta?.match(/\bexample="([^"]+)"/)?.[1] : undefined
        return name ? [picture(name), child] : [child]
      })
    }
    visit(tree)
  }
}

function picture(name: string): Node {
  const size = (examples as Record<string, { width: number; height: number }>)[name]
  if (!size) throw Error(`There is no picture of the example ${name}. Run packages/sdk/scripts/docs/draw.mjs.`)
  const image = (theme: string): Node => ({
    type: 'examplePicture', children: [],
    data: { hName: 'img', hProperties: { src: `/examples/${name}-${theme}.webp`, width: size.width, height: size.height, alt: 'What this code draws', loading: 'lazy', className: [`example-${theme}`] } },
  })
  return { type: 'examplePicture', data: { hName: 'div', hProperties: { className: ['example'] } }, children: [image('light'), image('dark')] }
}
