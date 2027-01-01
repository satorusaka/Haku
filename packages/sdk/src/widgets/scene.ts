// Declarative, serializable scene builders. These helpers only construct JSON;
// geometry and clock updates are evaluated by the trusted host.
import type { WidgetFont, WidgetRef, WidgetSceneComparison, WidgetSceneClip, WidgetSceneEquivalent, WidgetSceneMark, WidgetSceneNumber, WidgetSceneOperation, WidgetScenePaint, WidgetSceneTransform, WidgetSceneSweep, WidgetScenePoint, WidgetNode } from '@haku/contracts/widgets'
import { record } from './sources.ts'
import { widgetClockFields, widgetClockWeekDay, type WidgetClockFieldName } from '@haku/contracts/widgets'

export type { WidgetSceneClip, WidgetSceneEquivalent, WidgetSceneMark, WidgetSceneNumber, WidgetScenePaint, WidgetScenePoint, WidgetSceneTransform }
export type SceneEquivalent = WidgetSceneEquivalent
export type SceneOptions = {
  equivalent: SceneEquivalent
  fallback?: string
  unit?: string
  cadence?: 'minute'
  /** Where a fixed size sits in a box of other proportions: centred (default), or at the start or end of the spare axis. */
  align?: 'start' | 'end'
  paints?: Record<string, WidgetScenePaint>
  clips?: Record<string, WidgetSceneClip>
}
export type Scene = Extract<WidgetNode, {type:'scene'}>
export type Point = WidgetScenePoint
const ref = (name:string):WidgetRef => record({ref:name})

/** The time and date where the household is, in its language and clock. */
export const clock: Readonly<Record<WidgetClockFieldName, WidgetRef>> = Object.freeze(Object.fromEntries(
  Object.keys(widgetClockFields).map(name => [name, ref('$clock.' + name)])) as Record<WidgetClockFieldName, WidgetRef>)
/** One day of this week, from 0, the household's first weekday, to 6. */
export function clockWeekDay(index: 0 | 1 | 2 | 3 | 4 | 5 | 6): Readonly<Record<keyof typeof widgetClockWeekDay, WidgetRef>> {
  if (!Number.isInteger(index) || index < 0 || index > 6) throw new RangeError('clockWeekDay takes a position from 0 to 6.')
  return Object.freeze(Object.fromEntries(Object.keys(widgetClockWeekDay).map(name => [name, ref(`$clock.week.${index}.${name}`)]))) as Record<keyof typeof widgetClockWeekDay, WidgetRef>
}
/** The room the scene has. Use it in a `'fill'` scene to reach the edges. */
export const sceneSize = Object.freeze({ width: ref('$scene.width'), height: ref('$scene.height') })
/** Which line of the text an `over` with `each: 'line'` draws over, from 0, and how many there are. */
export const sceneLine = Object.freeze({ index: ref('$scene.line'), count: ref('$scene.lines') })
/** The number of this copy inside `repeat`. */
export const index: WidgetRef = ref('$index')

const operation = (op: WidgetSceneOperation['op'], args: WidgetSceneNumber[]):WidgetSceneNumber => record({op,args}) as unknown as WidgetSceneNumber
/** Adds. */
export const add = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('add',[a,b])
/** Subtracts. */
export const sub = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('sub',[a,b])
/** Multiplies. */
export const mul = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('mul',[a,b])
/** Divides. */
export const div = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('div',[a,b])
/** The smaller one. */
export const min = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('min',[a,b])
/** The larger one. */
export const max = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('max',[a,b])
/** The first value, or the second while the first is missing. */
export const coalesce = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('coalesce',[a,b])
/** Keeps a value between two others. */
export const clamp = (value:WidgetSceneNumber,low:WidgetSceneNumber,high:WidgetSceneNumber) => operation('clamp',[value,low,high])
/** Turns a value between `a` and `b` into one between `c` and `d`, and stops at the ends. */
export const mapClamp = (value:WidgetSceneNumber,a:WidgetSceneNumber,b:WidgetSceneNumber,c:WidgetSceneNumber,d:WidgetSceneNumber) => operation('mapClamp',[value,a,b,c,d])
/** The sine of an angle in degrees. */
export const sinDeg = (angle:WidgetSceneNumber) => operation('sinDeg',[angle])
/** The cosine of an angle in degrees. */
export const cosDeg = (angle:WidgetSceneNumber) => operation('cosDeg',[angle])
const num=(n:WidgetSceneNumber):WidgetSceneNumber => n
/** Compares two numbers, for `select`. */
export const compare = (op:WidgetSceneComparison['op'],a:WidgetSceneNumber,b:WidgetSceneNumber):WidgetSceneComparison => record({op,args:[a,b]}) as WidgetSceneComparison
/** `yes` while the condition holds, else `no`. */
export const select = (condition:boolean|WidgetRef|WidgetSceneComparison,yes:WidgetSceneNumber,no:WidgetSceneNumber) => operation('select',[condition as WidgetSceneNumber,yes,no])

/** A drawing. `size` is its own `[width, height]`, scaled to fit, or `'fill'` to draw in the tile's units. */
export function scene(size:readonly [number,number] | 'fill', marks:WidgetSceneMark[], options:SceneOptions):Scene {
  return record({type:'scene',size:size==='fill' ? 'fill' : [...size],equivalent:options.equivalent,marks:[...marks],
    ...(options.fallback ? {fallback:options.fallback}:{}),
    ...(options.unit ? {unit:options.unit}:{}), ...(options.cadence ? {cadence:options.cadence}:{}), ...(options.align ? {align:options.align}:{}),
    ...(options.paints ? {paints:options.paints}:{}), ...(options.clips ? {clips:options.clips}:{})}) as Scene
}
export type StrokeStyle = { cap?: 'round' | 'butt' | 'square'; dash?: WidgetSceneNumber[]; /** Only the stroke between these fractions of its length, 0 to 1. */ trim?: [WidgetSceneNumber, WidgetSceneNumber] }
const strokeStyle = (style:StrokeStyle={}) => ({...(style.cap ? {cap:style.cap}:{}), ...(style.dash ? {dash:[...style.dash]}:{}), ...(style.trim ? {trim:[...style.trim]}:{})})
/** A line. */
export const line = (x1:WidgetSceneNumber,y1:WidgetSceneNumber,x2:WidgetSceneNumber,y2:WidgetSceneNumber,stroke:WidgetSceneNumber=1,paint='primary',style?:StrokeStyle):WidgetSceneMark =>
  record({type:'line',from:[x1,y1],to:[x2,y2],stroke,paint,...strokeStyle(style)}) as WidgetSceneMark
/** Part of a circle, in degrees clockwise from three o'clock. */
export const arc = (center:Point,radius:WidgetSceneNumber,start:WidgetSceneNumber,sweep:WidgetSceneNumber,paint='primary',stroke:WidgetSceneNumber=1,style?:StrokeStyle):WidgetSceneMark =>
  record({type:'arc',center:[...center],radius,start,sweep,paint,stroke,...strokeStyle(style)}) as WidgetSceneMark
/** A rectangle, with round corners if you give a radius. */
export const rect = (x:WidgetSceneNumber,y:WidgetSceneNumber,width:WidgetSceneNumber,height:WidgetSceneNumber,fill:string,radius?:WidgetSceneNumber):WidgetSceneMark =>
  record({type:'rect',x,y,width,height,fill,...(radius===undefined?{}:{radius})}) as WidgetSceneMark
/** A filled circle. */
export const circle = (center:Point,radius:WidgetSceneNumber,fill:string):WidgetSceneMark =>
  record({type:'circle',center:[...center],radius,fill}) as WidgetSceneMark
/**
 * Dots on an even grid, from rows of text: maps, pixel art, heat maps. `a` to `i` is a dot in the first to ninth `fill`,
 * `.` or a space is an empty place, and a number repeats what follows it. `at` is the grid's top left and `spacing` the side of a place.
 */
export const dots = (at:Point,pattern:string|string[]|WidgetRef,spacing:WidgetSceneNumber,fill:string|string[]='primary',
  options:{size?:WidgetSceneNumber;shape?:'square'}={}):WidgetSceneMark =>
  record({type:'dots',at:[...at],pattern:Array.isArray(pattern) ? pattern.join('\n') : pattern,spacing,fill:Array.isArray(fill) ? [...fill] : fill,...options}) as WidgetSceneMark
/** Text or a number, centred on the height of `at`. */
export const sceneText = (at:Point,text:string|WidgetSceneNumber,size:WidgetSceneNumber,paint='primary',
  options:WidgetFont&{anchor?:'start'|'middle'|'end';digits?:number|WidgetRef;suffix?:string;grouping?:false;case?:'upper';maxWidth?:WidgetSceneNumber}={}):WidgetSceneMark =>
  record({type:'text',at:[...at],text,size,paint,...options}) as WidgetSceneMark
/** Any shape, as commands: `M`, `L`, `Q`, `C` and `Z`. */
export const path = (commands:Extract<WidgetSceneMark,{type:'path'}>['commands'], options:Partial<Omit<Extract<WidgetSceneMark,{type:'path'}>,'type'|'commands'>>={}):WidgetSceneMark =>
  record({type:'path',commands:[...commands],...options}) as WidgetSceneMark
/** Marks turned, moved, clipped or faded together. */
export const group = (children:WidgetSceneMark[], options:Partial<Omit<Extract<WidgetSceneMark,{type:'group'}>,'type'|'children'>>={}):WidgetSceneMark =>
  record({type:'group',children:[...children],...options}) as WidgetSceneMark
/** Turns marks around a point. */
export const rotate = (angle:WidgetSceneNumber,cx:WidgetSceneNumber,cy:WidgetSceneNumber,...children:WidgetSceneMark[]):WidgetSceneMark =>
  group(children,{rotate:[num(angle),cx,cy] as Extract<WidgetSceneMark,{type:'group'}>['rotate']})
/** Moves a mark to its new place smoothly when its value changes. */
export function glide(mark:WidgetSceneMark):WidgetSceneMark {
  if (mark.type==='repeat') return record({...mark,body:glide(mark.body)}) as WidgetSceneMark
  return record({...mark,transition:'move'}) as WidgetSceneMark
}
/** Draws a stroke like a pen when its `trim` changes: a slower `glide`. */
export function pen(mark:WidgetSceneMark):WidgetSceneMark {
  if (mark.type==='repeat') return record({...mark,body:pen(mark.body)}) as WidgetSceneMark
  return record({...mark,transition:'draw'}) as WidgetSceneMark
}
/** Moves a group, in its `transforms`. */
export const transform = (kind:'translate',x:WidgetSceneNumber,y:WidgetSceneNumber):WidgetSceneTransform => ['translate',x,y]
/** Turns a group, in its `transforms`. */
export const rotation = (angle:WidgetSceneNumber,x:WidgetSceneNumber,y:WidgetSceneNumber):WidgetSceneTransform => ['rotate',num(angle),x,y] as WidgetSceneTransform
/** Makes a group larger or smaller, in its `transforms`. */
export const scale = (factor:WidgetSceneNumber):WidgetSceneTransform => ['scale',factor] as WidgetSceneTransform
/** The same mark several times. For a count that depends on data, pass `{ count, max }`. */
export function repeat(count:number | {count:WidgetSceneNumber;max:number},body:(i:WidgetRef)=>WidgetSceneMark):WidgetSceneMark {
  return typeof count==='number'
    ? record({type:'repeat',count,body:body(index)}) as WidgetSceneMark
    : record({type:'repeat',count:count.count,max:count.max,body:body(index)}) as WidgetSceneMark
}
/** A clock hand that turns around (50, 50). `sweep` turns it smoothly instead of once a minute. */
export const hand = (angle:WidgetSceneNumber,endpointY:WidgetSceneNumber,stroke:WidgetSceneNumber,paint='primary',options:{sweep?:WidgetSceneSweep}={}):WidgetSceneMark =>
  group([line(50,50,50,endpointY,stroke,paint)],{rotate:[num(angle),50,50] as Extract<WidgetSceneMark,{type:'group'}>['rotate'],...(options.sweep?{sweep:options.sweep}:{})})
