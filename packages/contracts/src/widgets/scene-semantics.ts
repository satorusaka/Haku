import {
  angularSlices, invalidSceneArguments, sceneCondition, sceneCoordinateLimit as limit, sceneDotLimits, sceneDevelopmentEnvelope as envelope,
  sceneOperation, sceneSystemPaints,
} from './scene-expression.ts'
import { readSceneDots } from './scene-dots.ts'
import type { WidgetRef } from './types.ts'
import { checkFont } from './fonts.ts'
import { clockField } from './clock.ts'
import type { WidgetScene, WidgetSceneClip, WidgetSceneComparison, WidgetSceneMark, WidgetSceneNumber, WidgetScenePoint } from './scene-types.ts'
/** The reserved group clip that follows the tile's inner shape (doc 31 §2b). */
export const tileClip = 'tile'

const budget = {
  expandedMarks: envelope.expandedMarks,
  expandedSegments: envelope.expandedSegments,
  expressionSteps: envelope.expressionSteps,
  expandedTransforms: envelope.expandedTransforms,
  expandedClipUses: envelope.expandedClipUses,
  definitions: envelope.definitions,
}
export type SceneCost = Record<keyof typeof budget, number>
export function sceneCost(): SceneCost {
  return {expandedMarks:0,expandedSegments:0,expressionSteps:0,expandedTransforms:0,expandedClipUses:0,definitions:0}
}

type ReportIssue = (code: string, path: string, expected: string, actual: string, hint: string) => void
type ReadField = (ref: WidgetRef, path: string, expected: string[]) => void
const numbers = ['number','integer']
const systemPaints = new Set<string>(sceneSystemPaints)

export function checkScene(
  scene: WidgetScene, path: string, copies: number, cost: SceneCost, palette: readonly string[],
  fail: ReportIssue, costFailure: ReportIssue, readField: ReadField, lines = false,
): void {
  let exceeded = false
  function charge(dimension: keyof SceneCost, units: number, times: number, at: string) {
    if (exceeded) return false
    const next = cost[dimension] + units * times
    if (!Number.isSafeInteger(next) || next > budget[dimension]) {
      costFailure('COST_LIMIT',at,`≤ ${budget[dimension]} ${dimension}`,String(next),'Reduce scene geometry or repeated work.')
      exceeded = true
      return false
    }
    cost[dimension] = next
    return true
  }
  const paints = scene.paints ?? {}
  const clips = scene.clips ?? {}
  const paletteNames = new Set(palette)
  let secondSweepAt: string | undefined
  function read(ref: WidgetRef, at: string, expected: string[], indexed: boolean) {
    const [scope] = ref.ref.split('.')
    if (scope !== '$clock' && scope !== '$index' && scope !== '$scene') {
      readField(ref,at,expected)
      return
    }
    if (scope === '$index' && !indexed) {
      fail('SCOPE_INVALID',at,'repeat body',ref.ref,'Use the zero-based index inside a repeat body.')
      return
    }
    if (ref.ref.startsWith('$scene.line') && !lines) {
      fail('SCOPE_INVALID',at,"over with each: 'line'",ref.ref,'Only a drawing over each line of a text knows its line.')
      return
    }
    let kind: string | undefined = scope === '$clock' && ref.ref !== '$clock.secondAngle' ? clockField(ref.ref)?.type : undefined
    switch (ref.ref) {
      case '$clock.secondAngle':
        // Seconds are never re-rendered: the angle is only valid as the pivot angle of a second sweep.
        if (at !== secondSweepAt) {
          fail('SCOPE_INVALID',at,"rotate angle of a group with sweep: 'second'",ref.ref,'Use the second angle only to sweep a second hand.')
          return
        }
        kind = 'number'; break
      case '$scene.width': case '$scene.height': kind = 'number'; break
      case '$index': case '$scene.line': case '$scene.lines': kind = 'integer'; break
    }
    if (!kind) fail('FIELD_MISSING',at,expected.join(' or '),ref.ref,'Select a supported clock field, scene size or repeat binding.')
    else if (!expected.includes(kind)) fail('FIELD_TYPE',at,expected.join(' or '),kind,'Select a compatible scene binding.')
  }

  function compare(value: WidgetSceneComparison, at: string, times: number, indexed: boolean) {
    if (!charge('expressionSteps',1,times,at)) return
    const [a,b] = value.args.map((arg,i) => number(arg,at+'/args/'+i,times,indexed))
    if (a !== undefined && b !== undefined) return sceneCondition(value.op,a,b)
  }
  // Resolve bindings and check provable invalid math over the authored expression
  // tree. A multiply charged body is never materialized or iterated here.
  function number(value: WidgetSceneNumber, at: string, times: number, indexed: boolean): number | undefined {
    if (!charge('expressionSteps',1,times,at)) return
    if (typeof value === 'number') return value
    if ('ref' in value) {
      read(value,at,numbers,indexed)
      return
    }
    const argsPath = at+'/args'
    if (value.op === 'select') {
      const [condition,yes,no] = value.args
      let test: boolean | undefined
      if (typeof condition === 'boolean') test = condition
      else if ('ref' in condition) read(condition,argsPath+'/0',['boolean'],indexed)
      else test = compare(condition,argsPath+'/0',times,indexed)
      const a = number(yes,argsPath+'/1',times,indexed)
      const b = number(no,argsPath+'/2',times,indexed)
      return test === undefined ? undefined : test ? a : b
    }
    const args = value.args.map((arg,i) => number(arg,argsPath+'/'+i,times,indexed))
    if (exceeded) return
    if (value.op === 'coalesce') return args[0]
    const invalid = invalidSceneArguments(value.op,args)
    if (invalid !== undefined) {
      fail('EXPRESSION_DOMAIN',argsPath+'/'+invalid,'valid operator domain',String(args[invalid]),'Use a nonzero divisor and ordered bounds.')
      return
    }
    if (args.every(arg => arg !== undefined)) {
      const result = sceneOperation(value.op,args)
      if (result !== undefined && Number.isFinite(result)) return result
      fail('EXPRESSION_DOMAIN',at,'finite result','nonfinite','Reduce numeric operands.')
    }
  }

  /** Checks one shape's or gradient's numbers against the coordinate domain. */
  function geometry(at: string, times: number, indexed: boolean) {
    const field = (value: WidgetSceneNumber, suffix: string, min = -limit, max = limit) => {
      const fixed = number(value,at+'/'+suffix,times,indexed)
      if (fixed !== undefined && (fixed < min || fixed > max)) fail('DOMAIN_MISMATCH',at+'/'+suffix,`${min}–${max}`,String(fixed),'Use geometry within the scene coordinate domain.')
      return fixed
    }
    return { field, point: (value: WidgetScenePoint, suffix: string) => value.forEach((v,i) => field(v,suffix+'/'+i)) }
  }

  function checkShape(shape: WidgetSceneMark | WidgetSceneClip, at: string, times: number, indexed: boolean, closed: boolean) {
    if (exceeded) return
    const { field, point } = geometry(at,times,indexed)
    function paint(name: string, suffix: string) {
      if (!systemPaints.has(name) && !paletteNames.has(name) && !Object.hasOwn(paints,name))
        fail('DEFINITION_MISSING',at+'/'+suffix,'declared paint',name,'Use a system paint, palette color or local gradient.')
    }
    const fill = 'fill' in shape ? shape.fill : undefined
    const stroke = 'stroke' in shape ? shape.stroke : undefined
    const strokePaint = 'paint' in shape ? shape.paint : undefined
    if (Array.isArray(fill)) fill.forEach((name,i) => paint(name,'fill/'+i))
    else if (fill) paint(fill,'fill')
    if (stroke !== undefined) field(stroke,'stroke',Number.MIN_VALUE)
    const dash = 'dash' in shape ? shape.dash : undefined
    if (dash) {
      if (stroke === undefined) fail('INVALID_PAINT',at+'/dash','stroked mark','fill only','Dash a stroke, not a fill.')
      if (!charge('expandedSegments',dash.length,times,at+'/dash')) return
      dash.forEach((length,i) => field(length,'dash/'+i,0))
    }
    const trim = 'trim' in shape ? shape.trim : undefined
    if (trim) {
      if (stroke === undefined || dash) fail('INVALID_PAINT',at+'/trim','a stroke without dash',dash ? 'dash and trim' : 'fill only','Trim a plain stroke.')
      trim.forEach((part,i) => field(part,'trim/'+i))
    }
    if (strokePaint) paint(strokePaint,'paint')
    switch (shape.type) {
      case 'text':
        // A text run is charged as eight segments: glyph layout costs more than a line but is bounded at 32 characters.
        if (!charge('expandedSegments',8,times,at)) return
        point(shape.at,'at')
        field(shape.size,'size',Number.MIN_VALUE)
        if (shape.maxWidth !== undefined) field(shape.maxWidth,'maxWidth',Number.MIN_VALUE)
        if (typeof shape.text === 'object' && 'ref' in shape.text) {
          if (!charge('expressionSteps',1,times,at+'/text')) return
          read(shape.text,at+'/text',['string',...numbers],indexed)
        } else if (typeof shape.text !== 'string') number(shape.text,at+'/text',times,indexed)
        checkFont(shape,at,fail)
        if ((shape.digits !== undefined || shape.suffix !== undefined) && typeof shape.text === 'string')
          fail('INVALID_SHAPE',at+(shape.suffix !== undefined ? '/suffix' : '/digits'),'numeric text','literal text','Use digits and a suffix only with a number.')
        if (typeof shape.digits === 'object') read(shape.digits,at+'/digits',['integer'],indexed)
        break
      case 'line':
        if (!charge('expandedSegments',1,times,at)) return
        point(shape.from,'from')
        point(shape.to,'to')
        break
      case 'arc':
        if (!charge('expandedSegments',2,times,at)) return
        point(shape.center,'center')
        field(shape.radius,'radius',Number.MIN_VALUE)
        field(shape.start,'start')
        field(shape.sweep,'sweep',-360,360)
        break
      case 'rect':
        if (!charge('expandedSegments',shape.radius === undefined ? 4 : 8,times,at)) return
        field(shape.x,'x')
        field(shape.y,'y')
        field(shape.width,'width',0)
        field(shape.height,'height',0)
        if (shape.radius !== undefined) field(shape.radius,'radius',0)
        break
      case 'circle':
        if (!charge('expandedSegments',2,times,at)) return
        point(shape.center,'center')
        field(shape.radius,'radius',0)
        break
      case 'dots': {
        const { pattern } = shape
        const literal = typeof pattern === 'string' ? readSceneDots(pattern) : undefined
        // A pattern from data is charged as a full grid.
        const count = literal ? literal.runs.reduce((sum,run) => sum + run.count,0) : sceneDotLimits.side ** 2
        if (!charge('expandedSegments',Math.max(1,Math.ceil(count / sceneDotLimits.dotsPerSegment)),times,at+'/pattern')) return
        point(shape.at,'at')
        field(shape.spacing,'spacing',Number.MIN_VALUE)
        if (shape.size !== undefined) field(shape.size,'size',Number.MIN_VALUE)
        if (typeof pattern !== 'string') { read(pattern,at+'/pattern',['string'],indexed); break }
        const fills = Array.isArray(shape.fill) ? shape.fill.length : 1
        const beyond = literal!.runs.find(run => run.fill >= fills)
        if (literal!.problem) fail('INVALID_SHAPE',at+'/pattern',literal!.problem.expected,JSON.stringify(literal!.problem.found),`Correct character ${literal!.problem.at + 1} of the pattern.`)
        else if (beyond) fail('DEFINITION_MISSING',at+'/pattern',`a fill for each letter (${fills})`,String.fromCharCode(97 + beyond.fill),'Give the letter a fill, or use an earlier letter.')
        break
      }
      case 'path': {
        if (!charge('expandedSegments',shape.commands.length,times,at+'/commands')) return
        const strokeStyle = 'cap' in shape || 'join' in shape || 'dash' in shape
        if (!closed && (!fill && stroke === undefined || (stroke === undefined) !== (strokePaint === undefined) ||
          (stroke === undefined && strokeStyle))) {
          fail('INVALID_PAINT',at,'fill or complete stroke','incomplete path paint','Declare a fill or supply stroke width and paint together.')
        }
        let open = false
        for (const [i,command] of shape.commands.entries()) {
          const key = 'commands/'+i
          const [op,...operands] = command
          if (op === 'M') {
            if (closed && open) fail('INVALID_PATH',at+'/'+key,'closed subpath','open subpath','Close each clip subpath with Z.')
            open = true
          } else if (!open) {
            fail('INVALID_PATH',at+'/'+key,'move command (M)',op,'Begin each subpath with M.')
            break
          } else if (op === 'Z') open = false
          operands.forEach((arg,j) => field(arg,key+'/'+(j+1)))
        }
        if (closed && open) fail('INVALID_PATH',at+'/commands','closed subpath','open subpath','Close each clip subpath with Z.')
        break
      }
      case 'group': {
        if (shape.rotate && shape.transforms) fail('INVALID_TRANSFORM',at+'/rotate','one transform representation','rotate and transforms','Use rotate or an ordered transform list.')
        const length = shape.rotate ? 1 : shape.transforms?.length ?? 0
        if (!charge('expandedTransforms',length,times,at)) return
        if (shape.sweep) {
          const angle = shape.rotate?.[0]
          const expected = `$clock.${shape.sweep}Angle`
          if (!shape.rotate) fail('INVALID_TRANSFORM',at+'/sweep','rotate with a pivot','no rotate','Give a sweeping group rotate: [angle, cx, cy].')
          else if (typeof angle !== 'object' || !('ref' in angle) || angle.ref !== expected)
            fail('INVALID_TRANSFORM',at+'/rotate/0',expected,typeof angle === 'object' && 'ref' in angle ? angle.ref : 'expression','Bind the sweeping angle directly to the matching clock angle.')
          else if (shape.sweep === 'second') secondSweepAt = at+'/rotate/0'
        }
        shape.rotate?.forEach((arg,i) => field(arg,'rotate/'+i))
        secondSweepAt = undefined
        shape.transforms?.forEach(([op,...args],i) => args.forEach((arg,j) =>
          field(arg,`transforms/${i}/${j+1}`,op === 'scale' ? 1 / limit : -limit)))
        if (shape.opacity !== undefined) field(shape.opacity,'opacity',0,1)
        // A shadow is a filtered layer: it is charged like a clip use.
        if (shape.shadow && !charge('expandedClipUses',1,times,at+'/shadow')) return
        // So is a blur.
        if (shape.blur !== undefined && !charge('expandedClipUses',1,times,at+'/blur')) return
        // `tile` is the host's clip to the tile's inner shape at the scene's inset (doc 31 §2b); it needs no definition.
        if (shape.clip === tileClip) {
          if (!charge('expandedClipUses',1,times,at+'/clip')) return
        } else if (shape.clip) {
          if (!Object.hasOwn(clips,shape.clip))
            fail('DEFINITION_MISSING',at+'/clip','declared local clip',shape.clip,'Define the clip under scene clips.')
          if (!charge('expandedClipUses',1,times,at+'/clip')) return
        }
        break
      }
    }
  }

  function visit(mark: WidgetSceneMark, at: string, times: number, depth: number, indexed: boolean) {
    if (exceeded) return
    if (depth > envelope.depth) {
      costFailure('COST_LIMIT',at,`scene depth ≤ ${envelope.depth}`,String(depth),'Flatten group or repeat nesting.')
      exceeded = true
      return
    }
    if (!charge('expandedMarks',1,times,at)) return
    checkShape(mark,at,times,indexed,false)
    if (exceeded) return
    // The host fits the tile clip in the scene's own space, so it goes on a top-level group that isn't moved or repeated.
    if (mark.type === 'group' && mark.clip === tileClip && (depth !== 1 || mark.rotate || mark.transforms || mark.sweep))
      fail('INVALID_SHAPE',at+'/clip','tile clip on a top-level group without transforms','nested or transformed group',
        'Put clip: "tile" on a top-level group and move or turn its children instead.')
    if (mark.type === 'group') mark.children.forEach((child,i) => visit(child,at+'/children/'+i,times,depth+1,indexed))
    if (mark.type === 'repeat') {
      const literal = typeof mark.count === 'number'
      // An expression count is charged at its literal maximum before any expansion.
      const bound = literal ? mark.count as number : mark.max
      if (literal && mark.max !== undefined) {
        fail('INVALID_SHAPE',at+'/max','max only with an expression count',String(mark.max),'Remove max from a literal count.')
        return
      }
      if (bound === undefined) {
        fail('INVALID_SHAPE',at+'/max','literal maximum','missing','Bound an expression count with max.')
        return
      }
      if (bound > envelope.repeat) {
        costFailure('COST_LIMIT',at+(literal ? '/count' : '/max'),`repeat count ≤ ${envelope.repeat}`,String(bound),'Reduce the repeat count.')
        exceeded = true
        return
      }
      if (!literal) number(mark.count,at+'/count',times,indexed)
      visit(mark.body,at+'/body',times * bound,depth+1,true)
    }
  }

  if (typeof scene.equivalent === 'object') {
    if ('ref' in scene.equivalent) {
      if (!charge('expressionSteps',1,copies,path+'/equivalent')) return
      read(scene.equivalent,path+'/equivalent',['string',...numbers],false)
    } else number(scene.equivalent,path+'/equivalent',copies,false)
  }
  for (const [name,clip] of Object.entries(clips)) {
    const at = path+'/clips/'+name
    if (name === tileClip) fail('RESERVED_CLIP',at,'a name other than tile',name,'tile is the host clip to the tile shape. Rename this clip.')
    if (!charge('definitions',1,copies,at)) return
    checkShape(clip,at,copies,false,true)
  }
  for (const [name,paint] of Object.entries(paints)) {
    const at = path+'/paints/'+name
    if (!charge('definitions',1+paint.stops.length,copies,at)) return
    if (systemPaints.has(name) || paletteNames.has(name))
      fail('RESERVED_PAINT',at,'unique local name',name,'Choose a name distinct from system and palette paints.')
    const { field, point } = geometry(at,copies,false)
    if (paint.type === 'linear') {
      point(paint.from,'from')
      point(paint.to,'to')
    } else point(paint.center,'center')
    if (paint.type === 'radial') field(paint.radius,'radius',1 / limit)
    if (paint.type === 'angular') {
      // The host draws an angular gradient in slices, which cost what a path of that many segments does.
      if (!charge('expandedSegments',angularSlices,copies,at)) return
      if (paint.start !== undefined) field(paint.start,'start')
      if (paint.sweep !== undefined && field(paint.sweep,'sweep',-360,360) === 0)
        fail('INVALID_PAINT',at+'/sweep','a sweep other than 0','0','Turn the gradient by some degrees, or use a solid paint.')
    }
    let last = 0
    for (const [i,[offset,color]] of paint.stops.entries()) {
      const stop = at+'/stops/'+i
      if (offset < last) fail('INVALID_PAINT',stop+'/0','nondecreasing stop offsets',String(offset),'Order the paint stops.')
      last = offset
      if (Object.hasOwn(paints,color))
        fail('INVALID_PAINT',stop+'/1','solid system or palette paint',color,'Use solid stop colors so gradient dependencies cannot cycle.')
      else if (!systemPaints.has(color) && !paletteNames.has(color))
        fail('DEFINITION_MISSING',stop+'/1','declared paint',color,'Use a system paint or palette color.')
    }
  }
  scene.marks.forEach((mark,i) => visit(mark,path+'/marks/'+i,copies,1,false))
}

/** Declared cost of one scene, counted the way validation charges it (repeats at their literal maximum). */
export function measureSceneCost(scene: WidgetScene): SceneCost {
  const cost = sceneCost()
  const ignore = () => {}
  checkScene(scene,'',1,cost,Object.keys(scene.paints ?? {}),ignore,ignore,ignore)
  return cost
}

/**
 * Whether a scene fits the cost budget, judged from its declaration without expanding it. Renderers call this before
 * drawing so an artifact that skipped validation cannot expand without bound; anything that cannot be judged fails.
 */
export function sceneWithinBudget(scene: WidgetScene): boolean {
  let within = true
  const ignore = () => {}
  try {
    checkScene(scene,'',1,sceneCost(),Object.keys(scene.paints ?? {}),ignore,() => { within = false },ignore)
  } catch { return false }
  return within
}

/** Every scene in a layout tree with its JSON pointer, found by walking all nested nodes (styles, chips, overlays). */
export function scenesIn(root: unknown, base: string): { path: string; scene: WidgetScene }[] {
  const found: { path: string; scene: WidgetScene }[] = []
  const walk = (value: unknown, path: string) => {
    if (!value || typeof value !== 'object') return
    if ((value as { type?: unknown }).type === 'scene') { found.push({ path, scene: value as WidgetScene }); return }
    for (const [key, child] of Object.entries(value)) walk(child, path + '/' + key)
  }
  walk(root, base)
  return found
}
