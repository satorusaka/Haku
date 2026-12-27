import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

type Node = { type: string; url?: string; alt?: string | null; children?: Node[]; [key: string]: unknown }

/** Shows the picture that fits the theme. A page names the dark one, as in `![The editor](pictures/editor-dark.webp)`, and
 * `editor-light.webp` must be beside it. Runs before Fumadocs' own image plugin, which would import only the dark one. */
export function themePictures() {
  return (tree: Node, page: { path: string }) => {
    const imports: Node[] = []
    const add = (url: string) => {
      const name = `__picture${imports.length}`
      imports.push({ type: 'mdxjsEsm', data: { estree: { body: [{ type: 'ImportDeclaration', source: { type: 'Literal', value: `./${url}` },
        specifiers: [{ type: 'ImportDefaultSpecifier', local: { type: 'Identifier', name } }] }] } } })
      return name
    }
    const picture = (dark: string, alt: string): Node => {
      const light = dark.replace(/-dark\.webp$/, '-light.webp')
      for (const url of [dark, light]) if (!existsSync(resolve(dirname(page.path), url))) throw Error(`${page.path} shows ${url}, which doesn't exist.`)
      const { width, height } = webpSize(resolve(dirname(page.path), dark))
      const values = { light: { type: 'Identifier', name: add(light) }, dark: { type: 'Identifier', name: add(dark) },
        // Pictures are taken at twice their size.
        width: { type: 'Literal', value: width / 2 }, height: { type: 'Literal', value: height / 2 }, alt: { type: 'Literal', value: alt } }
      return { type: 'mdxJsxFlowElement', name: 'Picture', children: [], attributes: Object.entries(values).map(([name, expression]) => ({
        type: 'mdxJsxAttribute', name,
        value: { type: 'mdxJsxAttributeValueExpression', value: '', data: { estree: { type: 'Program', sourceType: 'module', body: [{ type: 'ExpressionStatement', expression }] } } },
      })) }
    }
    const visit = (node: Node) => {
      if (!node.children) return
      node.children = node.children.map(child => {
        const image = child.type === 'paragraph' && child.children?.length === 1 ? child.children[0]! : undefined
        if (image?.type === 'image' && image.url?.endsWith('-dark.webp')) return picture(image.url, image.alt ?? '')
        visit(child)
        return child
      })
    }
    visit(tree)
    tree.children?.unshift(...imports)
  }
}

/** From the header of a WebP file without transparency. */
function webpSize(file: string) {
  const bytes = readFileSync(file)
  if (bytes.toString('latin1', 8, 16) !== 'WEBPVP8 ') throw Error(`${file} isn't a lossy WebP picture.`)
  return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
}
