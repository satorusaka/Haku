// Doc 37, offered width: every stack offers its children its own width, and what can give way shrinks to that offer.
// Text and words in values end in an ellipsis; a unit drops out whole; icons, numbers and controls keep their size.
// When a row runs short, the lowest layout priority gives way first (text from data 0; the author's own words and a
// unit 1; `layoutPriority` to change it),
// as SwiftUI's proposal layout. `fixedSize()` keeps a node at its natural width. offered.css turns the attributes
// worked out here into flex shrink factors.
import type { WidgetModifier, WidgetNode } from '@haku/contracts/widgets'

/** Modifiers that only steer layout: they draw no wrapper of their own. */
export const layoutOnly = (m:WidgetModifier) => m.op === 'layoutPriority' || m.op === 'fixedSize'
export const drawsModifiers = (node:WidgetNode) => !!node.modifiers?.some(m => !layoutOnly(m))

type Give = number | 'fixed' | undefined
const cache = new WeakMap<object,Give>()
const wordFormats = new Set(['day','relativeDay','relativeTime'])

/** The child nodes laid out inside a node: an overlay's content takes no layout space, so it is left out. */
function nested(value:unknown, out:WidgetNode[]) {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) { for (const item of value) nested(item,out); return }
  if (typeof (value as {type?:unknown}).type === 'string') { out.push(value as WidgetNode); return }
  for (const [key,child] of Object.entries(value)) if (key !== 'modifiers' && key !== 'when') nested(child,out)
}

/**
 * How a node gives way in its stack: the layout priority of the first thing inside it to shrink, `fixed` for a node
 * that keeps its natural width, or undefined when nothing inside shrinks (an icon, a number, a control's glyph).
 */
export function giveOf(node:WidgetNode):Give {
  if (cache.has(node)) return cache.get(node)
  let give:Give
  if (node.modifiers?.some(m => m.op === 'fixedSize')) give = 'fixed'
  // Optional and preferred content drops out whole when it doesn't fit (fitContents), so it keeps its natural width
  // rather than shrinking: "64% · 3,000 K" loses "· 3,000 K", never shows "64 .3,000".
  else if ((node.priority === 'optional' || node.priority === 'preferred') && !node.modifiers?.some(m => m.op === 'layoutPriority')) give = undefined
  // A width the author set is the node's width; scenes, charts and pictures draw their own text inside the box they get.
  else if (node.modifiers?.some(m => m.op === 'frame' && typeof m.width === 'number') || ['scene','chart','image'].includes(node.type)) give = undefined
  else {
    // Words the author wrote ("Off", a " · " separator) are short and known, so names and other data give way first.
    if (node.type === 'text') give = typeof node.text === 'string' ? 1 : 0
    else if (node.type === 'value') give = node.format && wordFormats.has(node.format) ? 0 : node.unit !== undefined ? 1 : undefined
    else {
      const children:WidgetNode[] = []
      for (const [key,child] of Object.entries(node)) if (key !== 'modifiers' && key !== 'when') nested(child,children)
      for (const child of children) {
        const inner = giveOf(child)
        if (typeof inner === 'number' && (give === undefined || inner < (give as number))) give = inner
      }
    }
    const explicit = node.modifiers?.filter(m => m.op === 'layoutPriority').at(-1)
    if (give !== undefined && explicit?.op === 'layoutPriority') give = explicit.value
  }
  cache.set(node,give)
  return give
}

/** The attributes a node's outermost element (and each wrapper of a modified node) carries. */
export function offerAttributes(node:WidgetNode):{'data-give'?:number;'data-fixed'?:true} {
  const give = giveOf(node)
  return give === 'fixed' ? {'data-fixed':true} : give === undefined ? {} : {'data-give':give}
}
