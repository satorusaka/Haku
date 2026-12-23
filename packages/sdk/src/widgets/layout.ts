import type { WidgetCell, WidgetExpr, WidgetModifier, WidgetNode, WidgetStack, WidgetTrack } from '@haku/contracts/widgets'
import { record } from './sources.ts'

export const fixed = (size:number): WidgetTrack => ({ kind:'fixed',size })
export const intrinsic = (): WidgetTrack => ({ kind:'intrinsic' })
export const flex = (weight=1): WidgetTrack => ({ kind:'flex',weight })
export const cell = (row:number,column:number,child:WidgetNode,rowSpan=1,columnSpan=1): WidgetCell =>
  record({row,column,child,rowSpan,columnSpan})
export const grid = (columns:WidgetTrack[],rows:WidgetTrack[],cells:WidgetCell[],gap=0):WidgetNode =>
  record({type:'grid',columns,rows,cells,gap})
type StackOptions = NonNullable<WidgetStack['arrange']> & { axis:'horizontal'|'vertical' }
export const stack = ({ axis,...arrange }:StackOptions,...children:WidgetNode[]):WidgetNode =>
  record({type:axis==='horizontal' ? 'row' : 'column',arrange,children})
export const baseline = (...children:WidgetNode[]): WidgetNode => record({type:'row', align:'baseline', children})
export const alternatives = (...children:WidgetNode[]):WidgetNode => record({type:'alternatives',children})
export const preferred = (node:WidgetNode):WidgetNode => record({...node,priority:'preferred'})
export const modify = (node:WidgetNode,...modifiers:WidgetModifier[]):WidgetNode =>
  record({...node,modifiers:[...(node.modifiers ?? []),...modifiers]})
/** The same inset on every side, or `{horizontal, vertical}` for different ones across and down. */
export const padding = (inset:number | {horizontal:number; vertical:number}):WidgetModifier =>
  typeof inset === 'number' ? {op:'padding',all:inset} : {op:'padding',...inset}
/** Let this child reach the tile edge on the given sides, past the tile inset (doc 24). For graphics, media and controls, not text. */
export const bleed = (sides:Extract<WidgetModifier,{op:'bleed'}>['sides']='all'):WidgetModifier => ({op:'bleed',sides})
/**
 * Rounds and clips the node. `clip('concentric')` follows its container: the tile's corner (or the nearest concentric
 * ancestor's) minus the node's inset, the same on every corner (per corner where it is flush with an edge), floor 4, in the tile's corner shape. Prefer it to a number
 * for images, wells and chips that sit near the tile edge.
 */
export const clip = (radius:number | 'concentric'):WidgetModifier => ({op:'clip',radius})
/**
 * Tapping this node brings back the display's cover for `event`, such as the player's Now playing cover after someone
 * swiped it away, while the event's resource is the one bound to `input`. Otherwise the node is not a button.
 */
export const opensCover = (event:string, input:{alias:string}):WidgetModifier => ({op:'opensCover',event,input:input.alias})
/**
 * A size in units, or `'fill'`: take all the room the parent offers on that axis (a grid cell, a stack's share), like
 * SwiftUI's `.frame(maxWidth: .infinity)`. The modifiers before it and the node stretch to the filled box, so a tile made
 * of padding, background and clip fills its cell (HAK-455). `frame('fill')` fills both axes.
 */
export const frame = (size:{width?:number | 'fill';height?:number | 'fill'} | 'fill'):WidgetModifier =>
  size === 'fill' ? {op:'frame',width:'fill',height:'fill'} : {op:'frame',...size}
/**
 * Grow the node into all the room its stack gives it and scale everything inside by one factor until it fills that
 * room: a clock's digits, a big temperature (doc 36). Author it at its smallest size; `max` caps the growth (default 4),
 * `min` lets it shrink below the authored size (default 1, never). `align` places it across the room. Put it last.
 */
export const scaleToFill = (options:{min?:number; max?:number; align?:'start'|'center'|'end'; vertical?:'start'|'center'|'end'} = {}):WidgetModifier =>
  ({op:'scaleToFill',...options})
export const background = (paint:'primary'|'accent'|'surface'|'accentWash'):WidgetModifier => ({op:'background',paint})
/**
 * A categorical paint: a slot 0–7, or a calendar's colour, `tone(item.color)` (HAK-371). Tinted appearance paints it in
 * the key colour; `{tinted: 'keep'}` keeps the colour there too, for colours that carry meaning, such as a calendar's (HAK-439).
 */
export const tone = (index:WidgetExpr, options:{tinted?:'keep'} = {}):WidgetModifier =>
  ({op:'tone',index,...(options.tinted === 'keep' ? {tinted:'keep' as const} : {})})
/**
 * Draw content over a node at a corner, or beside it with `trailingTop`/`trailingBottom` (for AM/PM next to a time).
 * It takes no layout space: leave room for it, or the fit check reports it once it leaves the tile.
 */
export const overlay = (content:WidgetNode,anchor:Extract<WidgetModifier,{op:'overlay'}>['anchor']='topEnd',inset=0):WidgetModifier =>
  ({op:'overlay',content,anchor,inset})
/**
 * Doc 37: every stack offers its children its own width, and text, words in values and units shrink to what they are
 * offered (text ends in an ellipsis, a unit drops out whole). When a row runs short, the lowest priority gives way first:
 * text is 0 by default and a unit 1, while icons, numbers and controls never shrink. A higher number keeps its width
 * longer, as SwiftUI's `layoutPriority`: give a short status `layoutPriority(1)` so the name beside it truncates first.
 * Whole numbers from -3 to 3. Most widgets never need it.
 */
export const layoutPriority = (value:number):WidgetModifier => ({op:'layoutPriority',value})
/**
 * Doc 37: keep this node's natural width whatever its stack offers, as SwiftUI's `fixedSize()`: big clock digits, a line
 * that must never truncate. It never shrinks, so if it can't fit, the fit check reports it.
 */
export const fixedSize = ():WidgetModifier => ({op:'fixedSize'})
