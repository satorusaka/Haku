import { z } from 'zod'
import { sceneBlurLimit, sceneCoordinateLimit, sceneDotLimits, sceneDevelopmentEnvelope } from './scene-expression.ts'
import { fontFamilySchema, fontWeightSchema, fontWidthSchema, numeralsSchema, roundnessSchema } from './fonts.ts'
import type { WidgetSceneClip, WidgetSceneEquivalent, WidgetSceneMark, WidgetSceneNumber } from './scene-types.ts'

const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).refine(key => !Object.hasOwn(Object.prototype, key))
const reference = z.strictObject({ ref: z.string().max(512).regex(/^\$index$|^\$?[A-Za-z]\w*(?:\.(?:[A-Za-z]\w*|\d{1,2}))+$/) })
const literal = z.number().min(-sceneCoordinateLimit).max(sceneCoordinateLimit)
function numberSchema(): z.ZodType<WidgetSceneNumber> {
  const binary = z.tuple([numberValue,numberValue])
  return z.union([literal, reference, z.discriminatedUnion('op', [
    z.strictObject({op:z.enum(['add','sub','mul','div','min','max','coalesce']),args:binary}),
    z.strictObject({op:z.enum(['sinDeg','cosDeg']),args:z.tuple([numberValue])}),
    z.strictObject({op:z.literal('clamp'),args:z.tuple([numberValue,numberValue,numberValue])}),
    z.strictObject({op:z.literal('mapClamp'),args:z.tuple([numberValue,numberValue,numberValue,numberValue,numberValue])}),
    z.strictObject({op:z.literal('select'),args:z.tuple([
      z.union([z.boolean(),reference,z.strictObject({op:z.enum(['eq','lt','lte','gt','gte']),args:binary})]),
      numberValue,numberValue,
    ])}),
  ])])
}
const numberValue: z.ZodType<WidgetSceneNumber> = z.lazy(numberSchema)
const point = z.tuple([numberValue,numberValue])
const command = z.union([
  z.tuple([z.enum(['M','L']),numberValue,numberValue]),
  z.tuple([z.literal('Q'),numberValue,numberValue,numberValue,numberValue]),
  z.tuple([z.literal('C'),numberValue,numberValue,numberValue,numberValue,numberValue,numberValue]),
  z.tuple([z.literal('Z')]),
])
const transform = z.union([
  z.tuple([z.literal('translate'),numberValue,numberValue]),
  z.tuple([z.literal('rotate'),numberValue,numberValue,numberValue]),
  z.tuple([z.literal('scale'),numberValue]),
])
const rect = {type:z.literal('rect'),x:numberValue,y:numberValue,width:numberValue,height:numberValue,radius:numberValue.optional()}
const circle = {type:z.literal('circle'),center:point,radius:numberValue}
const path = {type:z.literal('path'),commands:z.array(command).min(2).max(sceneDevelopmentEnvelope.pathCommands),
  fillRule:z.enum(['nonzero','evenodd']).optional()}
const clip: z.ZodType<WidgetSceneClip> = z.discriminatedUnion('type',[z.strictObject(rect),z.strictObject(circle),z.strictObject(path)])
const stroke = {stroke:numberValue,paint:name,cap:z.enum(['round','butt','square']).optional(),dash:z.array(numberValue).min(1).max(8).optional(),trim:z.tuple([numberValue,numberValue]).optional()}
const transition = z.enum(['move','draw','none']).optional()
const mark: z.ZodType<WidgetSceneMark> = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({type:z.literal('text'),transition,at:point,text:z.union([z.string().min(1).max(32),numberValue]),size:numberValue,paint:name,
    family:fontFamilySchema.optional(),weight:fontWeightSchema.optional(),width:fontWidthSchema.optional(),roundness:roundnessSchema.optional(),numerals:numeralsSchema.optional(),italic:z.boolean().optional(),caseForms:z.boolean().optional(),
    anchor:z.enum(['start','middle','end']).optional(),digits:z.union([z.int().min(0).max(3),z.strictObject({ref:z.string().min(1).max(128)})]).optional(),suffix:z.string().min(1).max(8).optional(),grouping:z.literal(false).optional(),case:z.literal('upper').optional(),maxWidth:numberValue.optional()}),
  z.strictObject({...stroke,transition,type:z.literal('line'),from:point,to:point}),
  z.strictObject({...stroke,transition,type:z.literal('arc'),center:point,radius:numberValue,start:numberValue,sweep:numberValue}),
  z.strictObject({...rect,transition,fill:name}),
  z.strictObject({...circle,transition,fill:name}),
  z.strictObject({...path,transition,fill:name.optional(),stroke:numberValue.optional(),paint:name.optional(),cap:stroke.cap,dash:stroke.dash,trim:stroke.trim,join:z.enum(['round','bevel']).optional()}),
  z.strictObject({type:z.literal('group'),transition,children:z.array(mark).min(1),transforms:z.array(transform).min(1).max(sceneDevelopmentEnvelope.transforms).optional(),
    rotate:z.tuple([numberValue,numberValue,numberValue]).optional(),clip:name.optional(),opacity:numberValue.optional(),
    sweep:z.enum(['hour','minute','second']).optional(),shadow:z.literal('soft').optional(),blur:z.number().gt(0).max(sceneBlurLimit).optional()}),
  z.strictObject({type:z.literal('dots'),at:point,pattern:z.union([z.string().min(1).max(sceneDotLimits.text),reference]),spacing:numberValue,
    fill:z.union([name,z.array(name).min(1).max(sceneDotLimits.fills)]),size:numberValue.optional(),shape:z.literal('square').optional()}),
  z.strictObject({type:z.literal('repeat'),count:z.union([z.int().min(1),numberValue.refine(value => typeof value !== 'number')]),max:z.int().min(1).optional(),body:mark}),
]))
const ratio = z.number().min(0).max(1)
const boundedSize = z.number().min(1 / sceneCoordinateLimit).max(sceneCoordinateLimit)
const stopOpacity = z.union([ratio,z.strictObject({light:ratio,dark:ratio})])
const stop = z.union([z.tuple([ratio,name]),z.tuple([ratio,name,stopOpacity])])
const stops = z.array(stop).min(2).max(sceneDevelopmentEnvelope.gradientStops)
const literalPoint = z.tuple([literal,literal])
const scenePaintSchema = z.discriminatedUnion('type', [
  z.strictObject({type:z.literal('linear'),from:point,to:point,stops}),
  z.strictObject({type:z.literal('radial'),center:point,radius:numberValue,stops}),
  z.strictObject({type:z.literal('angular'),center:point,start:numberValue.optional(),sweep:numberValue.optional(),stops}),
])
/** Chart gradients are in plot fractions, which nothing but the plot changes, so their geometry stays literal. */
export const chartPaintSchema = z.discriminatedUnion('type', [
  z.strictObject({type:z.literal('linear'),from:literalPoint,to:literalPoint,stops}),
  z.strictObject({type:z.literal('radial'),center:literalPoint,radius:boundedSize,stops}),
  z.strictObject({type:z.literal('angular'),center:literalPoint,start:literal.optional(),
    sweep:z.number().min(-360).max(360).refine(value => value !== 0).optional(),stops}),
])
const label = z.string().max(256).refine(value => value.trim().length > 0)
const equivalent: z.ZodType<WidgetSceneEquivalent> = z.union([label,numberValue])
export const sceneSchema = z.strictObject({
  type:z.literal('scene'),size:z.union([z.tuple([boundedSize,boundedSize]),z.literal('fill')]),marks:z.array(mark).min(1),equivalent,
  fallback:label.optional(),unit:z.string().max(32).optional(),cadence:z.literal('minute').optional(),align:z.enum(['start','end']).optional(),
  paints:z.record(name,scenePaintSchema).optional(),clips:z.record(name,clip).optional(),
})
