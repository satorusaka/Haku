import { evaluateSceneNumber, readSceneDots, sceneCoordinateLimit, sceneDotLimits, sceneDevelopmentEnvelope, type WidgetSceneCommand, type WidgetSceneNumber, type WidgetScenePoint, type WidgetSceneTransform, type WidgetScene } from '@haku/contracts/widgets'

export type SceneResolver = ((ref: string) => unknown) & { mix?: (ref: string) => number | undefined }
/** The resolver inside a repeat, which adds the copy's number. */
export const indexed = (resolve: SceneResolver, i: number): SceneResolver => Object.assign((ref: string) => ref === '$index' ? i : resolve(ref), { mix: resolve.mix })

/** Evaluate a bounded scene expression. Missing or invalid operands suppress geometry. */
export function sceneNumber(value: WidgetSceneNumber, resolve: SceneResolver): number | undefined {
  const result=evaluateSceneNumber(value,resolve)
  return result===undefined||Math.abs(result)>sceneCoordinateLimit ? undefined : result
}

export function point(values: WidgetScenePoint, resolve: SceneResolver): [number,number] | undefined {
  const x=sceneNumber(values[0],resolve), y=sceneNumber(values[1],resolve)
  return x===undefined || y===undefined ? undefined : [x,y]
}

function n(value:number) { return Number(value.toFixed(4)).toString() }
function matrixNumber(value:number) { return Number(value.toFixed(10)).toString() }
export function pathData(commands: WidgetSceneCommand[], resolve: SceneResolver): string | undefined {
  const parts:string[]=[]
  for (const command of commands) {
    const op=command[0]
    if (op==='Z') { parts.push('Z'); continue }
    const values=command.slice(1).map(v=>sceneNumber(v as WidgetSceneNumber,resolve))
    if (values.some(v=>v===undefined)) return undefined
    parts.push(op+' '+(values as number[]).map(n).join(' '))
  }
  return parts.join(' ')
}

/**
 * A `dots` pattern as one path per fill. Each dot is a line of no length, which its round or square ends draw, so a
 * grid of thousands is a few elements and overlapping square dots leave no seams.
 */
export function dotPaths(pattern: string, x: number, y: number, spacing: number, fills: number): (string | undefined)[] {
  const read = readSceneDots(pattern.slice(0, sceneDotLimits.text + 1))
  const paths: string[][] = Array.from({ length: fills }, () => [])
  if (read.problem || pattern.length > sceneDotLimits.text) return []
  for (const { fill, row, column, count } of read.runs) {
    if (fill >= fills) continue
    for (let i = 0; i < count; i++) paths[fill]!.push(`M${n(x + (column + i + 0.5) * spacing)} ${n(y + (row + 0.5) * spacing)}h0`)
  }
  return paths.map(parts => parts.length ? parts.join('') : undefined)
}

export function arcPath(cx:number,cy:number,r:number,start:number,sweep:number):string | undefined {
  if (![cx,cy,r,start,sweep].every(Number.isFinite) || r<=0 || Math.abs(sweep)>360) return undefined
  if (sweep===0) return ''
  const rad=(angle:number)=>angle*Math.PI/180
  const xy=(angle:number):[number,number]=>[cx+r*Math.cos(rad(angle)),cy+r*Math.sin(rad(angle))]
  const [x1,y1]=xy(start)
  const large=Math.abs(sweep)>180 ? 1 : 0
  const dir=sweep>0 ? 1 : 0
  if (Math.abs(sweep)===360) {
    const [xm,ym]=xy(start+sweep/2)
    return `M ${n(x1)} ${n(y1)} A ${n(r)} ${n(r)} 0 1 ${dir} ${n(xm)} ${n(ym)} A ${n(r)} ${n(r)} 0 1 ${dir} ${n(x1)} ${n(y1)}`
  }
  const [x2,y2]=xy(start+sweep)
  return `M ${n(x1)} ${n(y1)} A ${n(r)} ${n(r)} 0 ${large} ${dir} ${n(x2)} ${n(y2)}`
}

type Matrix=[number,number,number,number,number,number]
const IDENTITY:Matrix=[1,0,0,1,0,0]
function multiply(a:Matrix,b:Matrix):Matrix {
  return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]
}
export function transformMatrix(transforms:WidgetSceneTransform[],resolve:SceneResolver):string | undefined {
  let matrix=IDENTITY
  for (const transform of transforms) {
    let next:Matrix
    if (transform[0]==='translate') {
      const x=sceneNumber(transform[1],resolve),y=sceneNumber(transform[2],resolve)
      if (x===undefined||y===undefined) return undefined
      next=[1,0,0,1,x,y]
    } else if (transform[0]==='scale') {
      const scale=sceneNumber(transform[1],resolve)
      if (scale===undefined||scale<1/sceneCoordinateLimit) return undefined
      next=[scale,0,0,scale,0,0]
    } else {
      const angle=sceneNumber(transform[1],resolve),x=sceneNumber(transform[2],resolve),y=sceneNumber(transform[3],resolve)
      if (angle===undefined||x===undefined||y===undefined) return undefined
      const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
      next=[c,s,-s,c,x-c*x+s*y,y-s*x-c*y]
    }
    matrix=multiply(next,matrix)
  }
  return `matrix(${matrix.map(matrixNumber).join(' ')})`
}

/**
 * The scene's coordinate space. A fixed size is scaled to fit (contain). 'fill' uses the CSS pixels the scene
 * receives, so a drawing reaches every edge at any footprint. Either way `$scene.width` and `$scene.height` read it.
 */
export function sceneViewport(size:WidgetScene['size'],measured:{width:number;height:number}|undefined,align?:WidgetScene['align'],unit=1):
  {width:number;height:number;preserve:'xMidYMid meet'|'xMinYMin meet'|'xMaxYMax meet'|'none'}|undefined {
  // `align` puts a fixed drawing at the start or end of whichever axis has room to spare.
  const preserve=align==='start' ? 'xMinYMin meet' as const : align==='end' ? 'xMaxYMax meet' as const : 'xMidYMid meet' as const
  if (size!=='fill') return size.every(v=>Number.isFinite(v)&&v>0) ? {width:size[0],height:size[1],preserve} : undefined
  if (!measured||!(measured.width>0)||!(measured.height>0)||![measured.width,measured.height].every(Number.isFinite)) return undefined
  // Round to device-independent hundredths so Studio and Display resolve identical expressions.
  const round=(v:number)=>Math.round(v*100)/100
  // A fill scene is in layout units: the measured CSS px over the zoom, so its marks scale with the page.
  return {width:round(measured.width/unit),height:round(measured.height/unit),preserve:'none'}
}

/** Repetitions to draw: a literal count, or an expression floored and clamped to 0…max. Invalid input draws none. */
export function repeatCount(mark:{count:number|WidgetSceneNumber;max?:number},resolve:SceneResolver):number|undefined {
  const limit=typeof mark.count==='number' ? mark.count : mark.max
  if (limit===undefined||!Number.isSafeInteger(limit)||limit<0||limit>sceneDevelopmentEnvelope.repeat) return undefined
  if (typeof mark.count==='number') return mark.count
  const value=sceneNumber(mark.count,resolve)
  return value===undefined ? undefined : Math.min(limit,Math.max(0,Math.floor(value+1e-9)))
}

/** SVG dash pattern, or none when absent or any length is missing or negative (the stroke then draws solid). */
export function dashArray(dash:WidgetSceneNumber[]|undefined,resolve:SceneResolver):string|undefined {
  if (!dash?.length) return undefined
  const lengths=dash.map(v=>sceneNumber(v,resolve))
  return lengths.some(v=>v===undefined||v<0) ? undefined : (lengths as number[]).map(n).join(' ')
}

/**
 * The SVG attributes that draw a stroke between two fractions of its length, `null` when nothing of it shows. The length
 * is normalised to 1 with `pathLength`; the gap is longer than the stroke so it never repeats.
 */
export function trimStroke(trim:[WidgetSceneNumber,WidgetSceneNumber]|undefined,resolve:SceneResolver):{pathLength:number;strokeDasharray:string;strokeDashoffset:string}|undefined|null {
  if (!trim) return undefined
  const [from,to]=trim.map(v=>{ const at=sceneNumber(v,resolve); return at===undefined ? undefined : Math.min(1,Math.max(0,at)) })
  if (from===undefined||to===undefined||to-from<=0.0005) return null
  return from===0&&to===1 ? undefined : {pathLength:1,strokeDasharray:n(to-from)+' 2',strokeDashoffset:n(-from)}
}
