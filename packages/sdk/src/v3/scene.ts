// Declarative, serializable scene builders. These helpers only construct JSON;
// geometry and clock updates are evaluated by the trusted host.
import type { V3Font, V3Ref, V3SceneComparison, V3SceneClip, V3SceneEquivalent, V3SceneMark, V3SceneNumber, V3SceneOperation, V3ScenePaint, V3SceneTransform, V3SceneSweep, V3ScenePoint, V3Node } from '@haku/contracts/v3'
import { record } from './sources.ts'
import { v3ClockFields, v3ClockWeekDay, type V3ClockFieldName } from '@haku/contracts/v3'

export type { V3SceneClip, V3SceneEquivalent, V3SceneMark, V3SceneNumber, V3ScenePaint, V3ScenePoint, V3SceneTransform }
export type SceneEquivalent = V3SceneEquivalent
export type SceneOptions = {
  equivalent: SceneEquivalent
  fallback?: string
  unit?: string
  cadence?: 'minute'
  /** Where a fixed size sits in a box of other proportions: centred (default), or at the start or end of the spare axis. */
  align?: 'start' | 'end'
  paints?: Record<string, V3ScenePaint>
  clips?: Record<string, V3SceneClip>
}
export type Scene = Extract<V3Node, {type:'scene'}>
export type Point = V3ScenePoint
const ref = (name:string):V3Ref => record({ref:name})

/**
 * Host supplied, read-only civil time values (`$clock`, see `v3ClockFields` in `@haku/contracts/v3`): the time, its
 * hours and minutes as shown, AM/PM, weekday, month, year, ISO week and day of the year, all in the household's time
 * zone, locale and hour cycle. Hand angles are for scenes; every other field also binds in text, values and `when`.
 */
export const clock: Readonly<Record<V3ClockFieldName, V3Ref>> = Object.freeze(Object.fromEntries(
  Object.keys(v3ClockFields).map(name => [name, ref('$clock.' + name)])) as Record<V3ClockFieldName, V3Ref>)
/**
 * One day of this week by its position in the household's week, 0 (the first weekday) to 6 (HAK-302): `weekday`,
 * `weekdayLong`, `weekdayMin`, `narrow`, `day`, `month`, `today`, `past` and `weekend`. For a strip of seven columns or a
 * week column that spreads over a fixed height; `fitList({ source: clock.week })` lays the week out as a list instead.
 */
export function clockWeekDay(index: 0 | 1 | 2 | 3 | 4 | 5 | 6): Readonly<Record<keyof typeof v3ClockWeekDay, V3Ref>> {
  if (!Number.isInteger(index) || index < 0 || index > 6) throw new RangeError('clockWeekDay takes a position from 0 to 6.')
  return Object.freeze(Object.fromEntries(Object.keys(v3ClockWeekDay).map(name => [name, ref(`$clock.week.${index}.${name}`)]))) as Record<keyof typeof v3ClockWeekDay, V3Ref>
}
/**
 * The scene's resolved coordinate size: the logical size of a fixed scene, or the CSS pixels a 'fill' scene receives.
 * Use it to place marks against the real edges, for example a line at `sub(sceneSize.height, 1)`.
 */
export const sceneSize = Object.freeze({ width: ref('$scene.width'), height: ref('$scene.height'),
  /** CSS pixels per layout unit in a fill scene (zoom / 100), 1 in a fixed scene. Multiply by it for zoom-true sizes. */
  unit: ref('$scene.unit') })
/** Repeat body lexical index, available only within repeat(). */
export const index: V3Ref = ref('$index')

const operation = (op: V3SceneOperation['op'], args: V3SceneNumber[]):V3SceneNumber => record({op,args}) as unknown as V3SceneNumber
export const add = (a:V3SceneNumber,b:V3SceneNumber) => operation('add',[a,b])
export const sub = (a:V3SceneNumber,b:V3SceneNumber) => operation('sub',[a,b])
export const mul = (a:V3SceneNumber,b:V3SceneNumber) => operation('mul',[a,b])
export const div = (a:V3SceneNumber,b:V3SceneNumber) => operation('div',[a,b])
export const min = (a:V3SceneNumber,b:V3SceneNumber) => operation('min',[a,b])
export const max = (a:V3SceneNumber,b:V3SceneNumber) => operation('max',[a,b])
/** Use the first non-null binding, falling back to the second. */
export const coalesce = (a:V3SceneNumber,b:V3SceneNumber) => operation('coalesce',[a,b])
export const clamp = (value:V3SceneNumber,low:V3SceneNumber,high:V3SceneNumber) => operation('clamp',[value,low,high])
export const mapClamp = (value:V3SceneNumber,a:V3SceneNumber,b:V3SceneNumber,c:V3SceneNumber,d:V3SceneNumber) => operation('mapClamp',[value,a,b,c,d])
export const sinDeg = (angle:V3SceneNumber) => operation('sinDeg',[angle])
export const cosDeg = (angle:V3SceneNumber) => operation('cosDeg',[angle])
const num=(n:V3SceneNumber):V3SceneNumber => n
/** Compare two numbers inside a scene, for select(). */
export const compare = (op:V3SceneComparison['op'],a:V3SceneNumber,b:V3SceneNumber):V3SceneComparison => record({op,args:[a,b]}) as V3SceneComparison
/** `yes` when the condition holds, else `no`; the condition is a boolean, a bound boolean or a comparison. */
export const select = (condition:boolean|V3Ref|V3SceneComparison,yes:V3SceneNumber,no:V3SceneNumber) => operation('select',[condition as V3SceneNumber,yes,no])

/** `size` is a logical [width, height] scaled to fit, or 'fill' to draw in the pixels the scene receives. */
export function scene(size:readonly [number,number] | 'fill', marks:V3SceneMark[], options:SceneOptions):Scene {
  return record({type:'scene',size:size==='fill' ? 'fill' : [...size],equivalent:options.equivalent,marks:[...marks],
    ...(options.fallback ? {fallback:options.fallback}:{}),
    ...(options.unit ? {unit:options.unit}:{}), ...(options.cadence ? {cadence:options.cadence}:{}), ...(options.align ? {align:options.align}:{}),
    ...(options.paints ? {paints:options.paints}:{}), ...(options.clips ? {clips:options.clips}:{})}) as Scene
}
export type StrokeStyle = { cap?: 'round' | 'butt' | 'square'; dash?: V3SceneNumber[] }
const strokeStyle = (style:StrokeStyle={}) => ({...(style.cap ? {cap:style.cap}:{}), ...(style.dash ? {dash:[...style.dash]}:{})})
export const line = (x1:V3SceneNumber,y1:V3SceneNumber,x2:V3SceneNumber,y2:V3SceneNumber,stroke:V3SceneNumber=1,paint='primary',style?:StrokeStyle):V3SceneMark =>
  record({type:'line',from:[x1,y1],to:[x2,y2],stroke,paint,...strokeStyle(style)}) as V3SceneMark
export const arc = (center:Point,radius:V3SceneNumber,start:V3SceneNumber,sweep:V3SceneNumber,paint='primary',stroke:V3SceneNumber=1,style?:StrokeStyle):V3SceneMark =>
  record({type:'arc',center:[...center],radius,start,sweep,paint,stroke,...strokeStyle(style)}) as V3SceneMark
export const rect = (x:V3SceneNumber,y:V3SceneNumber,width:V3SceneNumber,height:V3SceneNumber,fill:string,radius?:V3SceneNumber):V3SceneMark =>
  record({type:'rect',x,y,width,height,fill,...(radius===undefined?{}:{radius})}) as V3SceneMark
export const circle = (center:Point,radius:V3SceneNumber,fill:string):V3SceneMark =>
  record({type:'circle',center:[...center],radius,fill}) as V3SceneMark
/**
 * Text inside a scene: a literal, a bound field or a number expression, centred vertically on `at`. Options pick a
 * curated `family`, a `weight` and `width` by name or number, and `numerals` when the default is wrong.
 */
export const sceneText = (at:Point,text:string|V3SceneNumber,size:V3SceneNumber,paint='primary',
  options:V3Font&{anchor?:'start'|'middle'|'end';digits?:number|V3Ref;suffix?:string;grouping?:false;case?:'upper'}={}):V3SceneMark =>
  record({type:'text',at:[...at],text,size,paint,...options}) as V3SceneMark
export const path = (commands:Extract<V3SceneMark,{type:'path'}>['commands'], options:Partial<Omit<Extract<V3SceneMark,{type:'path'}>,'type'|'commands'>>={}):V3SceneMark =>
  record({type:'path',commands:[...commands],...options}) as V3SceneMark
export const group = (children:V3SceneMark[], options:Partial<Omit<Extract<V3SceneMark,{type:'group'}>,'type'|'children'>>={}):V3SceneMark =>
  record({type:'group',children:[...children],...options}) as V3SceneMark
export const rotate = (angle:V3SceneNumber,cx:V3SceneNumber,cy:V3SceneNumber,...children:V3SceneMark[]):V3SceneMark =>
  group(children,{rotate:[num(angle),cx,cy] as Extract<V3SceneMark,{type:'group'}>['rotate']})
/** Let the host glide this mark between reported values (geometry, transform and opacity) instead of snapping. */
export function glide(mark:V3SceneMark):V3SceneMark {
  if (mark.type==='repeat') return record({...mark,body:glide(mark.body)}) as V3SceneMark
  return record({...mark,transition:'move'}) as V3SceneMark
}
export const transform = (kind:'translate',x:V3SceneNumber,y:V3SceneNumber):V3SceneTransform => ['translate',x,y]
export const rotation = (angle:V3SceneNumber,x:V3SceneNumber,y:V3SceneNumber):V3SceneTransform => ['rotate',num(angle),x,y] as V3SceneTransform
export const scale = (factor:V3SceneNumber):V3SceneTransform => ['scale',factor] as V3SceneTransform
/**
 * Repeat a body with `$index`. Pass a literal count, or `{ count, max }` where count is an expression (for example
 * `div(sceneSize.height, 8)` for a fixed pitch) and max is the literal bound charged against the budget.
 */
export function repeat(count:number | {count:V3SceneNumber;max:number},body:(i:V3Ref)=>V3SceneMark):V3SceneMark {
  return typeof count==='number'
    ? record({type:'repeat',count,body:body(index)}) as V3SceneMark
    : record({type:'repeat',count:count.count,max:count.max,body:body(index)}) as V3SceneMark
}
/**
 * A clock hand pivoting on (50, 50). Pass `sweep` with the hand's own `clock.<unit>Angle` to let the host turn it
 * continuously on a live clock (steps once a minute under low power or reduced motion; second hands hide).
 */
export const hand = (angle:V3SceneNumber,endpointY:V3SceneNumber,stroke:V3SceneNumber,paint='primary',options:{sweep?:V3SceneSweep}={}):V3SceneMark =>
  group([line(50,50,50,endpointY,stroke,paint)],{rotate:[num(angle),50,50] as Extract<V3SceneMark,{type:'group'}>['rotate'],...(options.sweep?{sweep:options.sweep}:{})})
