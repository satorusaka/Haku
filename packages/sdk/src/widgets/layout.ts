import type { WidgetCell, WidgetExpr, WidgetModifier, WidgetNode, WidgetStack, WidgetTrack } from '@haku/contracts/widgets'
import { record } from './sources.ts'

/** A track of this many units. */
export const fixed = (size:number): WidgetTrack => ({ kind:'fixed',size })
/** A track as big as its content. */
export const intrinsic = (): WidgetTrack => ({ kind:'intrinsic' })
/** A track that takes a share of the room left. */
export const flex = (weight=1): WidgetTrack => ({ kind:'flex',weight })
/** A node in a grid. Rows and columns count from 1. */
export const cell = (row:number,column:number,child:WidgetNode,rowSpan=1,columnSpan=1): WidgetCell =>
  record({row,column,child,rowSpan,columnSpan})
/** Lines things up in rows and columns. Each track is `fixed`, `intrinsic` or `flex`. */
export const grid = (columns:WidgetTrack[],rows:WidgetTrack[],cells:WidgetCell[],gap=0):WidgetNode =>
  record({type:'grid',columns,rows,cells,gap})
type StackOptions = NonNullable<WidgetStack['arrange']> & { axis:'horizontal'|'vertical' }
/** Children in a row or a column. */
export const stack = ({ axis,...arrange }:StackOptions,...children:WidgetNode[]):WidgetNode =>
  record({type:axis==='horizontal' ? 'row' : 'column',arrange,children})
/** A row whose texts sit on one line, whatever their size. */
export const baseline = (...children:WidgetNode[]): WidgetNode => record({type:'row', align:'baseline', children})
/** Draws the first child that fits. Each must show the same required things. */
export const alternatives = (...children:WidgetNode[]):WidgetNode => record({type:'alternatives',children})
/** Drops the node whole when it doesn't fit, after the `optional` ones. */
export const preferred = (node:WidgetNode):WidgetNode => record({...node,priority:'preferred'})
/** Changes a node, one modifier after the other. */
export const modify = (node:WidgetNode,...modifiers:WidgetModifier[]):WidgetNode =>
  record({...node,modifiers:[...(node.modifiers ?? []),...modifiers]})
/** Space around the node, the same on every side or different across and down. */
export const padding = (inset:number | {horizontal:number; vertical:number}):WidgetModifier =>
  typeof inset === 'number' ? {op:'padding',all:inset} : {op:'padding',...inset}
/** Reaches past the tile's padding to its edge. For pictures, charts and controls, not text. */
export const bleed = (sides:Extract<WidgetModifier,{op:'bleed'}>['sides']='all'):WidgetModifier => ({op:'bleed',sides})
/** Rounds the corners. `concentric` follows the corner of the tile, or of the node around it. */
export const clip = (radius:number | 'concentric'):WidgetModifier => ({op:'clip',radius})
/** Brings back a cover someone closed, when the node is tapped. */
export const opensCover = (event:string, input:{alias:string}):WidgetModifier => ({op:'opensCover',event,input:input.alias})
/** A size in units, or `fill` for all the room there is. `maxWidth`, such as `50%`, is the most of its stack's width it takes. */
export const frame = (size:{width?:number | 'fill';height?:number | 'fill';maxWidth?:`${number}%`} | 'fill'):WidgetModifier =>
  size === 'fill' ? {op:'frame',width:'fill',height:'fill'} : {op:'frame',...size}
/**
 * Grows the node, type included, until it fills its room. Draw it at its smallest size. `max` is 4 times unless you
 * say. It goes last.
 */
export const scaleToFill = (options:{min?:number; max?:number; align?:'start'|'center'|'end'; vertical?:'start'|'center'|'end'} = {}):WidgetModifier =>
  ({op:'scaleToFill',...options})
/** A colour behind the node. */
export const background = (paint:'primary'|'accent'|'surface'|'accentWash'):WidgetModifier => ({op:'background',paint})
/**
 * Paints the node and its accent text in a colour: a number from 0 to 7, or a calendar's such as `item.color`.
 * `tinted: 'keep'` keeps it on tinted displays.
 */
export const tone = (index:WidgetExpr, options:{tinted?:'keep'} = {}):WidgetModifier =>
  ({op:'tone',index,...(options.tinted === 'keep' ? {tinted:'keep' as const} : {})})
/**
 * Draws something over a corner of the node, or just past its end with `trailingTop` and `trailingBottom`. It takes
 * no space.
 */
export const overlay = (content:WidgetNode,anchor:Extract<WidgetModifier,{op:'overlay'}>['anchor']='topEnd',inset=0):WidgetModifier =>
  ({op:'overlay',content,anchor,inset})
/**
 * Draws something over the whole node, at its size, or larger with a negative `inset`. `each: 'line'` draws it over each
 * line of the node's text instead, such as a line through the words, and a scene reads which one as `sceneLine`.
 * `behind` draws it behind the node.
 */
export const over = (content:WidgetNode, options:{inset?:number; each?:'line'; behind?:true} = {}):WidgetModifier =>
  ({op:'over',content,inset:options.inset ?? 0,...(options.each ? {each:options.each} : {}),...(options.behind ? {behind:true as const} : {})})
/**
 * Which part of a row gets shorter first: the lowest, from -3 to 3. Text is 0 and a unit 1. Numbers, icons and
 * controls never shrink.
 */
export const layoutPriority = (value:number):WidgetModifier => ({op:'layoutPriority',value})
/** Never lets the node shrink, for text that must show whole. */
export const fixedSize = ():WidgetModifier => ({op:'fixedSize'})
