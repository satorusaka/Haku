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

/**
 * Host supplied, read-only civil time values (`$clock`, see `widgetClockFields` in `@haku/contracts/widgets`): the time, its
 * hours and minutes as shown, AM/PM, weekday, month, year, ISO week and day of the year, all in the household's time
 * zone, locale and hour cycle. Hand angles are for scenes; every other field also binds in text, values and `when`.
 */
export const clock: Readonly<Record<WidgetClockFieldName, WidgetRef>> = Object.freeze(Object.fromEntries(
  Object.keys(widgetClockFields).map(name => [name, ref('$clock.' + name)])) as Record<WidgetClockFieldName, WidgetRef>)
/**
 * One day of this week by its position in the household's week, 0 (the first weekday) to 6 (HAK-302): `weekday`,
 * `weekdayLong`, `weekdayMin`, `narrow`, `day`, `month`, `today`, `past` and `weekend`. For a strip of seven columns or a
 * week column that spreads over a fixed height; `fitList({ source: clock.week })` lays the week out as a list instead.
 */
export function clockWeekDay(index: 0 | 1 | 2 | 3 | 4 | 5 | 6): Readonly<Record<keyof typeof widgetClockWeekDay, WidgetRef>> {
  if (!Number.isInteger(index) || index < 0 || index > 6) throw new RangeError('clockWeekDay takes a position from 0 to 6.')
  return Object.freeze(Object.fromEntries(Object.keys(widgetClockWeekDay).map(name => [name, ref(`$clock.week.${index}.${name}`)]))) as Record<keyof typeof widgetClockWeekDay, WidgetRef>
}
/**
 * The scene's resolved coordinate size: the logical size of a fixed scene, or the layout units a 'fill' scene receives
 * (its CSS pixels over the page zoom, so marks scale with the zoom).
 * Use it to place marks against the real edges, for example a line at `sub(sceneSize.height, 1)`.
 */
export const sceneSize = Object.freeze({ width: ref('$scene.width'), height: ref('$scene.height') })
/** Repeat body lexical index, available only within repeat(). */
export const index: WidgetRef = ref('$index')

const operation = (op: WidgetSceneOperation['op'], args: WidgetSceneNumber[]):WidgetSceneNumber => record({op,args}) as unknown as WidgetSceneNumber
export const add = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('add',[a,b])
export const sub = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('sub',[a,b])
export const mul = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('mul',[a,b])
export const div = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('div',[a,b])
export const min = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('min',[a,b])
export const max = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('max',[a,b])
/** Use the first non-null binding, falling back to the second. */
export const coalesce = (a:WidgetSceneNumber,b:WidgetSceneNumber) => operation('coalesce',[a,b])
export const clamp = (value:WidgetSceneNumber,low:WidgetSceneNumber,high:WidgetSceneNumber) => operation('clamp',[value,low,high])
export const mapClamp = (value:WidgetSceneNumber,a:WidgetSceneNumber,b:WidgetSceneNumber,c:WidgetSceneNumber,d:WidgetSceneNumber) => operation('mapClamp',[value,a,b,c,d])
export const sinDeg = (angle:WidgetSceneNumber) => operation('sinDeg',[angle])
export const cosDeg = (angle:WidgetSceneNumber) => operation('cosDeg',[angle])
const num=(n:WidgetSceneNumber):WidgetSceneNumber => n
/** Compare two numbers inside a scene, for select(). */
export const compare = (op:WidgetSceneComparison['op'],a:WidgetSceneNumber,b:WidgetSceneNumber):WidgetSceneComparison => record({op,args:[a,b]}) as WidgetSceneComparison
/** `yes` when the condition holds, else `no`; the condition is a boolean, a bound boolean or a comparison. */
export const select = (condition:boolean|WidgetRef|WidgetSceneComparison,yes:WidgetSceneNumber,no:WidgetSceneNumber) => operation('select',[condition as WidgetSceneNumber,yes,no])

/** `size` is a logical [width, height] scaled to fit, or 'fill' to draw in the pixels the scene receives. */
export function scene(size:readonly [number,number] | 'fill', marks:WidgetSceneMark[], options:SceneOptions):Scene {
  return record({type:'scene',size:size==='fill' ? 'fill' : [...size],equivalent:options.equivalent,marks:[...marks],
    ...(options.fallback ? {fallback:options.fallback}:{}),
    ...(options.unit ? {unit:options.unit}:{}), ...(options.cadence ? {cadence:options.cadence}:{}), ...(options.align ? {align:options.align}:{}),
    ...(options.paints ? {paints:options.paints}:{}), ...(options.clips ? {clips:options.clips}:{})}) as Scene
}
export type StrokeStyle = { cap?: 'round' | 'butt' | 'square'; dash?: WidgetSceneNumber[] }
const strokeStyle = (style:StrokeStyle={}) => ({...(style.cap ? {cap:style.cap}:{}), ...(style.dash ? {dash:[...style.dash]}:{})})
export const line = (x1:WidgetSceneNumber,y1:WidgetSceneNumber,x2:WidgetSceneNumber,y2:WidgetSceneNumber,stroke:WidgetSceneNumber=1,paint='primary',style?:StrokeStyle):WidgetSceneMark =>
  record({type:'line',from:[x1,y1],to:[x2,y2],stroke,paint,...strokeStyle(style)}) as WidgetSceneMark
export const arc = (center:Point,radius:WidgetSceneNumber,start:WidgetSceneNumber,sweep:WidgetSceneNumber,paint='primary',stroke:WidgetSceneNumber=1,style?:StrokeStyle):WidgetSceneMark =>
  record({type:'arc',center:[...center],radius,start,sweep,paint,stroke,...strokeStyle(style)}) as WidgetSceneMark
export const rect = (x:WidgetSceneNumber,y:WidgetSceneNumber,width:WidgetSceneNumber,height:WidgetSceneNumber,fill:string,radius?:WidgetSceneNumber):WidgetSceneMark =>
  record({type:'rect',x,y,width,height,fill,...(radius===undefined?{}:{radius})}) as WidgetSceneMark
export const circle = (center:Point,radius:WidgetSceneNumber,fill:string):WidgetSceneMark =>
  record({type:'circle',center:[...center],radius,fill}) as WidgetSceneMark
/**
 * Text inside a scene: a literal, a bound field or a number expression, centred vertically on `at`. Options pick a
 * curated `family`, a `weight` and `width` by name or number, and `numerals` when the default is wrong.
 */
export const sceneText = (at:Point,text:string|WidgetSceneNumber,size:WidgetSceneNumber,paint='primary',
  options:WidgetFont&{anchor?:'start'|'middle'|'end';digits?:number|WidgetRef;suffix?:string;grouping?:false;case?:'upper';maxWidth?:WidgetSceneNumber}={}):WidgetSceneMark =>
  record({type:'text',at:[...at],text,size,paint,...options}) as WidgetSceneMark
export const path = (commands:Extract<WidgetSceneMark,{type:'path'}>['commands'], options:Partial<Omit<Extract<WidgetSceneMark,{type:'path'}>,'type'|'commands'>>={}):WidgetSceneMark =>
  record({type:'path',commands:[...commands],...options}) as WidgetSceneMark
export const group = (children:WidgetSceneMark[], options:Partial<Omit<Extract<WidgetSceneMark,{type:'group'}>,'type'|'children'>>={}):WidgetSceneMark =>
  record({type:'group',children:[...children],...options}) as WidgetSceneMark
export const rotate = (angle:WidgetSceneNumber,cx:WidgetSceneNumber,cy:WidgetSceneNumber,...children:WidgetSceneMark[]):WidgetSceneMark =>
  group(children,{rotate:[num(angle),cx,cy] as Extract<WidgetSceneMark,{type:'group'}>['rotate']})
/** Let the host glide this mark between reported values (geometry, transform and opacity) instead of snapping. */
export function glide(mark:WidgetSceneMark):WidgetSceneMark {
  if (mark.type==='repeat') return record({...mark,body:glide(mark.body)}) as WidgetSceneMark
  return record({...mark,transition:'move'}) as WidgetSceneMark
}
export const transform = (kind:'translate',x:WidgetSceneNumber,y:WidgetSceneNumber):WidgetSceneTransform => ['translate',x,y]
export const rotation = (angle:WidgetSceneNumber,x:WidgetSceneNumber,y:WidgetSceneNumber):WidgetSceneTransform => ['rotate',num(angle),x,y] as WidgetSceneTransform
export const scale = (factor:WidgetSceneNumber):WidgetSceneTransform => ['scale',factor] as WidgetSceneTransform
/**
 * Repeat a body with `$index`. Pass a literal count, or `{ count, max }` where count is an expression (for example
 * `div(sceneSize.height, 8)` for a fixed pitch) and max is the literal bound charged against the budget.
 */
export function repeat(count:number | {count:WidgetSceneNumber;max:number},body:(i:WidgetRef)=>WidgetSceneMark):WidgetSceneMark {
  return typeof count==='number'
    ? record({type:'repeat',count,body:body(index)}) as WidgetSceneMark
    : record({type:'repeat',count:count.count,max:count.max,body:body(index)}) as WidgetSceneMark
}
/**
 * A clock hand pivoting on (50, 50). Pass `sweep` with the hand's own `clock.<unit>Angle` to let the host turn it
 * continuously on a live clock (steps once a minute under low power or reduced motion; second hands hide).
 */
export const hand = (angle:WidgetSceneNumber,endpointY:WidgetSceneNumber,stroke:WidgetSceneNumber,paint='primary',options:{sweep?:WidgetSceneSweep}={}):WidgetSceneMark =>
  group([line(50,50,50,endpointY,stroke,paint)],{rotate:[num(angle),50,50] as Extract<WidgetSceneMark,{type:'group'}>['rotate'],...(options.sweep?{sweep:options.sweep}:{})})
