import { v2ValueValidator, type V2ValueSchema as Schema } from '../v2-capabilities.ts'
import { photoSelectionSchema } from '../photos.ts'
import { isIconName } from '../icons.ts'
import type { WidgetAction, WidgetChoiceOptions, WidgetFieldPredicate, WidgetDiagnostic, WidgetExpr, WidgetManifest, WidgetNode, WidgetPredicate, WidgetRef, WidgetRegistry, WidgetScalar, WidgetSetting } from './types.ts'
import { checkScene, sceneCost } from './scene-semantics.ts'
import { checkFont } from './fonts.ts'
import { widgetTimelineItems, widgetTimelineMarks } from './timeline.ts'
import { widgetFootprintSpans, widgetFootprintsOverlap } from './footprints.ts'
import { clockField } from './clock.ts'
import { sunField } from './sun.ts'
import { checkChart, isHistoryCapability } from './chart-semantics.ts'
import { historyCapabilityKind, historyCaps, historyRequestAt, historyWindows } from './history.ts'
import { reportSettingKinds } from './report-settings.ts'
import { calendarCaps, calendarColors, calendarRangeCapability, isCalendarColor } from './calendar-range.ts'
import { layoutActions } from './grants.ts'
import { combineProblems, entryList, inputReportSchema, isListInput, widgetListInputCap } from './list-input.ts'
import { developmentEnvelope, error, pointerPart, widgetTextSetting } from './wire.ts'
import { weatherConditions } from './forecast.ts'
import { eventScope, isEventKind, displayEventKinds } from './events.ts'

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}
function issue(code: string, path: string, expected: string, actual: string, hint: string): WidgetDiagnostic {
  return { ...error(code, path, expected, actual, hint), phase: 'semantic' }
}
function isStep(value: number, min: number, step: number) {
  const index = (value - min) / step
  return Number.isSafeInteger(Math.round(index)) && Math.abs(index - Math.round(index)) < 1e-8
}
/** Text paints that follow the key colour, beside the package's palette names. */
const textKeyPaints: readonly string[] = ['accent', 'accentSecondary']

export function validSetting(s: WidgetSetting, value: unknown) {
  switch (s.kind) {
    case 'text': return typeof value === 'string' && value.length <= (s.maxLength ?? widgetTextSetting.defaultMax)
    case 'hourCycle': return value === 'auto' || value === 'h23' || value === 'h12'
    case 'toggle': case 'background': return typeof value === 'boolean'
    case 'number': return typeof value === 'number' && s.min <= value && value <= s.max && isStep(value, s.min, s.step)
    case 'choice': return s.options.some(option => option.value === value)
    case 'icon': return isIconName(value)
    case 'color': return value === 'key' || isCalendarColor(value)
    case 'list': {
      // Null follows the device, so only a list of an input's options can hold it.
      if (value === null) return !Array.isArray(s.options)
      if (!Array.isArray(value) || value.length > s.max || !value.every(optionValue) || new Set(value).size !== value.length) return false
      const fixed = Array.isArray(s.options) ? s.options.map(option => option.value) : undefined
      return !fixed || value.every(item => fixed.includes(item))
    }
    case 'optionIcons': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false
      const entries = Object.entries(value)
      return entries.length <= 16 && entries.every(([option, icon]) => optionValue(option) && isIconName(icon))
    }
    case 'photos': return value === null || photoSelectionSchema.safeParse(value).success
  }
}
const optionValue = (value: unknown) => typeof value === 'string' && value.length >= 1 && value.length <= 64 && !/[\p{Cc}\p{Cs}]/u.test(value)

export function validateSettings(manifest: WidgetManifest, overrides: unknown): WidgetDiagnostic[] {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return [error('INVALID_SETTINGS','/settings','object',typeof overrides,'Supply named setting values.')]
  }
  const issues: WidgetDiagnostic[] = []
  for (const [key, value] of Object.entries(overrides)) {
    const declared = own(manifest.settings, key)
    if (!declared || !validSetting(declared, value)) issues.push(issue('INVALID_SETTING','/settings/' + pointerPart(key),
      declared?.kind ?? 'declared setting', typeof value, 'Use a declared setting and its allowed value range.'))
  }
  return issues
}

export function settingType(setting: WidgetSetting): Schema {
  if (setting.kind === 'number') return {
    type: Number.isInteger(setting.min) && Number.isInteger(setting.step) ? 'integer' : 'number',
    minimum: setting.min, maximum: setting.max,
  }
  if (setting.kind === 'choice') {
    const values = setting.options.map(option => option.value)
    return values.every(value => typeof value === 'number')
      ? { type: values.every(Number.isInteger) ? 'integer' : 'number', minimum: Math.min(...values as number[]), maximum: Math.max(...values as number[]) }
      : { type: 'string', maxLength: 64, enum: values as string[] }
  }
  if (setting.kind === 'icon') return { type: 'string', maxLength: 64 }
  if (setting.kind === 'color') return { type: 'string', maxLength: 8, enum: ['key', ...calendarColors] }
  if (setting.kind === 'hourCycle') return { type: 'string', maxLength: 4, enum: ['auto','h23','h12'] }
  if (setting.kind === 'list') return {
    type: 'array', maxItems: setting.max, nullable: !Array.isArray(setting.options),
    items: { type: 'string', maxLength: 64, ...(Array.isArray(setting.options) ? { enum: setting.options.map(option => option.value) } : {}) },
  }
  // Only whether anything is chosen can be read; the host plays the photos.
  if (setting.kind === 'photos') return { type: 'object', properties: {}, nullable: true }
  if (setting.kind === 'optionIcons') return { type: 'map', maxEntries: 16, values: { type: 'string', maxLength: 64 } }
  return setting.kind === 'text' ? { type: 'string', maxLength: setting.maxLength ?? widgetTextSetting.defaultMax } : { type: 'boolean' }
}

type Field = Schema & { unit?: string; format?: string }
type Expected = { type: 'number' | 'integer' | 'boolean' | 'string' | 'instant'; unit?: string; nullable?: boolean; choices?: readonly string[] }

/** Typed-list consumer check shared by prototypes. No chart renderer or history schema is enabled here. */
export function validateListFields(source: Schema, expected: Record<string, Expected>, path: string): WidgetDiagnostic[] {
  if (source.type !== 'array') return [issue('LIST_REQUIRED',path,'array',source.type,'Bind a bounded list.')]
  const issues: WidgetDiagnostic[] = []
  for (const [key, requirement] of Object.entries(expected)) {
    const at = path + '/' + pointerPart(key)
    const actual: Field | undefined = source.items.type === 'object' ? own(source.items.properties,key) : undefined
    if (!actual) issues.push(issue('FIELD_MISSING',at,requirement.type,'missing','Select an existing item field.'))
    else if (requirement.type === 'instant' ? actual.type !== 'string' || (actual as { format?: string }).format !== 'date-time'
      : actual.type !== requirement.type && !(actual.type === 'integer' && requirement.type === 'number')) {
      issues.push(issue('FIELD_TYPE',at,requirement.type,actual.type,'Select a field of the required type.'))
    } else if ((actual.nullable || (source.items.type === 'object' && !source.items.required?.includes(key))) && !requirement.nullable) {
      issues.push(issue('NULL_POLICY_REQUIRED',at,'required field','nullable or optional','Declare a fallback or a gap policy.'))
    } else if (requirement.unit && requirement.unit !== actual.unit) {
      issues.push(issue('UNIT_MISMATCH',at,requirement.unit,actual.unit ?? 'unknown','Bind a compatible unit.'))
    } else if (requirement.choices && actual.type === 'string' && (!actual.enum || actual.enum.some(x => !requirement.choices!.includes(x)))) {
      issues.push(issue('DOMAIN_MISMATCH',at,requirement.choices.join(', '),actual.enum?.join(', ') ?? 'unrestricted string','Choose a compatible enum.'))
    }
  }
  return issues
}

type Scope = { /** Inside a repeat over this list input's entries (HAK-482): `$item` is one entry, and controls act on it. */ entries?: string; dialog?:boolean; decoration?: boolean; list?: boolean; alternative?:boolean; item?: Schema; group?: Schema; control?: Schema; complication?: boolean; /** A repeat's scale (HAK-313): `$list.low` and `$list.high`. */ scale?: Schema; /** A repeat that counts (HAK-490): `$list.count`, in its items and its leading. */ counted?: boolean; /** Rows of a list with `mark` (HAK-705): `$list.marked`. */ marked?: boolean; /** The line for the rows that don't fit (HAK-706), and the list they are from. */ rest?: Schema; /** A timeline's mark (HAK-708): `$list.time`. */ time?: boolean; /** Inside a fitted list's row (HAK-616): the input its rows come from, and whether a button may sit there. */ rows?: { input: string; keyed: boolean; scrolls: boolean }; /** Drawn over each line of a text (HAK-735): `$scene.line` and `$scene.lines`. */ lines?: boolean }
/** The longest key a list's row may have: a command names its row by it. */
const maxRowKey = 256
const boolean: Schema = {type:'boolean'}
const string: Schema = {type:'string',maxLength:4096}
const instantField: Schema = {type:'string',maxLength:64}
const clockSchema = (field: {type:string; minimum?:number; maximum?:number}) => (field.type === 'instant' ? instantField : field.type === 'string' ? string
  : { type:field.type, ...(field.minimum !== undefined ? { minimum:field.minimum, maximum:field.maximum } : {}) }) as Schema
const words = (maxLength: number): Schema => ({type:'string',maxLength,nullable:true})
const photoFields = { date:words(64), place:words(200), album:words(200) }
const photoSchema: Schema = {type:'object',nullable:true,properties:photoFields}
const ownPhotoSchema: Schema = {type:'object',nullable:true,properties:{image:{type:'string',maxLength:4096,format:'picture'},...photoFields}}
const scalar = ['boolean','string','number','integer']
const numeric = ['number','integer']
export function checkBindings(manifest: WidgetManifest, registry: WidgetRegistry) {
  const issues: WidgetDiagnostic[] = []
  const seen = new Set<string>()
  function capability(alias: string) {
    const input = own(manifest.inputs,alias)
    return input && own(registry,input.capability)
  }
  /** The report an alias reads: a list input's `{ entries }` (HAK-481), else its capability's report. */
  function reportOf(alias: string) {
    const input = own(manifest.inputs,alias)
    return input && inputReportSchema(input,registry)
  }
  for (const [alias,input] of Object.entries(manifest.inputs)) {
    if (!capability(alias)) issues.push(issue('UNKNOWN_CAPABILITY', '/inputs/' + alias + '/capability','registered capability',input.capability,'Install the capability or select an available one.'))
    if (input.history && !isHistoryCapability(input.capability))
      issues.push(issue('HISTORY_REQUEST','/inputs/' + alias + '/history','history capability',input.capability,'Request a window only from a history input.'))
    else if (input.history) {
      const cap = historyCaps[historyCapabilityKind[input.capability as keyof typeof historyCapabilityKind]]
      if (input.history.maxItems > cap) issues.push(issue('HISTORY_CAP','/inputs/' + alias + '/history/maxItems','≤ ' + cap,String(input.history.maxItems),'Request fewer items or a coarser resolution.'))
      // Requests by size (HAK-488) name the widget's own fixed footprints.
      for (const [size, request] of Object.entries(input.historyByFootprint ?? {})) {
        const at = '/inputs/' + alias + '/historyByFootprint/' + pointerPart(size)
        if (!manifest.layouts.some(layout => layout.footprint === size)) issues.push(issue('HISTORY_REQUEST',at,'a layout footprint',size,'Name one of the widget\'s own sizes.'))
        if (request.maxItems > cap) issues.push(issue('HISTORY_CAP',at + '/maxItems','≤ ' + cap,String(request.maxItems),'Request fewer items or a coarser resolution.'))
      }
      // P-HAK-18: the Owner picks the period from a choice setting whose options are all history windows.
      for (const [at, request] of [['/inputs/' + alias + '/history', input.history] as const, ...Object.entries(input.historyByFootprint ?? {})
        .map(([size, request]) => ['/inputs/' + alias + '/historyByFootprint/' + pointerPart(size), request] as const)]) {
        if (typeof request.window !== 'object') continue
        const declared = own(manifest.settings, request.window.ref.slice('$settings.'.length))
        if (declared?.kind !== 'choice' || !declared.options.every(option => (historyWindows as readonly unknown[]).includes(option.value)))
          issues.push(issue('HISTORY_WINDOW',at + '/window','a choice setting of history windows',request.window.ref,
            'Offer the windows as a choice setting: options ' + historyWindows.join(', ') + '.'))
      }
    }
    if (input.historyByFootprint && !input.history)
      issues.push(issue('HISTORY_REQUEST','/inputs/' + alias + '/historyByFootprint','a default history request','none','Declare the request every other size reads.'))
  }
  for (const [alias,input] of Object.entries(manifest.inputs)) {
    const path = '/inputs/' + alias + '/range'
    if (input.range && input.capability !== calendarRangeCapability)
      issues.push(issue('CALENDAR_REQUEST',path,calendarRangeCapability,input.capability,'Request a date range only from a calendar range input.'))
    else if (!input.range && input.capability === calendarRangeCapability)
      issues.push(issue('CALENDAR_REQUEST',path,'span and maxItems','none','Declare which dates the widget shows and how many events it can take.'))
    else if (input.range && input.range.maxItems > calendarCaps.events)
      issues.push(issue('CALENDAR_CAP',path + '/maxItems','≤ ' + calendarCaps.events,String(input.range.maxItems),'Request fewer events.'))
  }
  // HAK-723: settings the extension needs for this input's report. History and calendars have requests of their own.
  for (const [alias,input] of Object.entries(manifest.inputs)) {
    if (!input.settings) continue
    const path = '/inputs/' + pointerPart(alias) + '/settings'
    if (input.history || input.range || input.multiple)
      issues.push(issue('REPORT_SETTINGS',path,'one resource\'s current report',input.multiple ? 'multiple' : input.history ? 'history' : 'range','Pass settings only from an input that binds one resource and reads its current report.'))
    input.settings.forEach((key, index) => {
      const kind = own(manifest.settings, key)?.kind
      if (!kind || !(reportSettingKinds as readonly string[]).includes(kind))
        issues.push(issue('REPORT_SETTINGS',path + '/' + index,'a setting of kind ' + reportSettingKinds.join(', '),kind ? kind + ' ' + key : key,'Name one of the widget\'s own settings.'))
      else if (input.settings!.indexOf(key) !== index)
        issues.push(issue('REPORT_SETTINGS',path + '/' + index,'each setting once',key,'Remove the repeated setting.'))
    })
  }
  // HAK-353: calendar ranges combine several resources into one report, which has no one device to send commands to or
  // to fill from a cover's event. HAK-481: any other capability reads them as a list, one entry per resource, whose
  // controls act on one entry each from inside a repeat over the entries (HAK-482), never from the drawer.
  const commanded = new Set(layoutActions([manifest.layouts, manifest.drawer]).map(action => action.input))
  const drawerCommanded = new Set(layoutActions(manifest.drawer).map(action => action.input))
  const covered = new Set((manifest.presents ?? []).map(item => item.input))
  for (const [alias,input] of Object.entries(manifest.inputs)) {
    if (!input.multiple) continue
    const path = '/inputs/' + pointerPart(alias) + '/multiple'
    if (covered.has(alias))
      issues.push(issue('MULTIPLE_INPUT',path,'one resource','a cover input','A cover fills this input from one event. Bind one resource.'))
    else if (isListInput(input)) {
      if (input.multiple.max !== undefined && input.multiple.max > widgetListInputCap)
        issues.push(issue('MULTIPLE_INPUT',path+'/max','≤ '+widgetListInputCap,String(input.multiple.max),`A list input takes up to ${widgetListInputCap} resources.`))
      if (drawerCommanded.has(alias))
        issues.push(issue('MULTIPLE_INPUT','/drawer','controls on one resource',alias,'Put a list input\'s controls in a repeat over its entries, one per entry.'))
      const contract = capability(alias)
      if (contract && input.multiple.combine) for (const { key, expected } of combineProblems(contract.report,input.multiple.combine))
        issues.push(issue('MULTIPLE_INPUT',path+'/combine/'+pointerPart(key),expected,key,'Combine a field with a rule that fits it.'))
      if (input.history && input.multiple.combine)
        issues.push(issue('MULTIPLE_INPUT',path+'/combine','a list of current reports','history','History is read for each resource on its own.'))
    } else if (input.multiple.combine)
      issues.push(issue('MULTIPLE_INPUT',path+'/combine','a list input',input.capability,'Calendars already read as one.'))
    else if (commanded.has(alias))
      issues.push(issue('MULTIPLE_INPUT',path,'no controls','controls','Send commands to an input that binds one resource; a combined input has none.'))
  }
  const backgrounds = Object.entries(manifest.settings).filter(([, setting]) => setting.kind === 'background')
  for (const [name] of backgrounds.slice(1)) issues.push(issue('BACKGROUND_SETTING','/settings/' + pointerPart(name),
    'at most one background setting',String(backgrounds.length),'Keep one background setting; it switches the whole tile surface.'))
  const colors = Object.entries(manifest.settings).filter(([, setting]) => setting.kind === 'color')
  for (const [name] of colors.slice(1)) issues.push(issue('COLOR_SETTING','/settings/' + pointerPart(name),
    'at most one color setting',String(colors.length),'Keep one color setting; it paints the whole widget\'s accent.'))
  const cycles = Object.entries(manifest.settings).filter(([, setting]) => setting.kind === 'hourCycle')
  for (const [name] of cycles.slice(1)) issues.push(issue('HOUR_CYCLE_SETTING','/settings/' + pointerPart(name),
    'at most one hour cycle setting',String(cycles.length),'Keep one hour cycle setting; it sets the whole widget\'s clock.'))
  const photoSettings = Object.entries(manifest.settings).filter(([, setting]) => setting.kind === 'photos')
  for (const [name] of photoSettings.slice(1)) issues.push(issue('PHOTOS_SETTING','/settings/' + pointerPart(name),
    'at most one photos setting',String(photoSettings.length),'Keep one photos setting; its photo is the widget\'s $photo.'))
  for (const [name, setting] of Object.entries(manifest.settings)) {
    if (!validSetting(setting, setting.default)) issues.push(issue('INVALID_SETTING', '/settings/' + name + '/default',setting.kind,'invalid default','Use a default within the declared domain.'))
    // HAK-352: a list or optionIcons setting draws its options from a declared input's list of strings.
    const sources = setting.kind === 'list' || setting.kind === 'optionIcons'
      ? [['options', Array.isArray(setting.options) ? undefined : setting.options], ['offeredBy', setting.kind === 'list' ? setting.offeredBy : undefined]] as const : []
    for (const [key, ref] of sources) {
      if (!ref) continue
      const [alias = '', ...parts] = ref.ref.split('.')
      let field: Schema | undefined = alias.startsWith('$') ? undefined : reportOf(alias)
      for (const part of parts) field = field?.type === 'object' ? own(field.properties, part) : undefined
      if (field?.type !== 'array' || field.items.type !== 'string')
        issues.push(issue('SETTING_OPTIONS','/settings/' + pointerPart(name) + '/' + key,'a declared input\'s list of strings',ref.ref,
          'Name an input field that reports the options, such as control.modes.'))
    }
  }

  if (manifest.slots && Object.keys(manifest.slots).length && !manifest.layouts.some(layout => layout.footprint === 'page'))
    issues.push(issue('SLOT_PAGE_ONLY','/slots','a page layout','tile layouts only','Slots belong to Full Page layouts. Add a page layout or remove the slots.'))
  // Doc 29 (HAK-263): a cover presents host event kinds on its page layout, filling one input from the event's resource.
  const covers = !!manifest.presents?.length
  if (covers && !manifest.layouts.some(layout => layout.footprint === 'page'))
    issues.push(issue('COVER_PAGE_ONLY','/presents','a page layout','tile layouts only','Covers are Full Page widgets. Add a page layout.'))
  const presented = new Set<string>()
  manifest.presents?.forEach(({event,input},index) => {
    const at = '/presents/' + index
    if (!isEventKind(event)) issues.push(issue('EVENT_UNKNOWN',at+'/event','a host event kind',event,'Present one of the host event kinds, such as media.playing.'))
    else if (!own(manifest.inputs,input)) issues.push(issue('UNKNOWN_INPUT',at+'/input','a declared input',input,'Name the input the event fills.'))
    else if (manifest.inputs[input]!.capability !== displayEventKinds[event].capability)
      issues.push(issue('EVENT_INPUT',at+'/input',displayEventKinds[event].capability,manifest.inputs[input]!.capability,'Fill an input of the event’s capability.'))
    if (presented.has(event)) issues.push(issue('EVENT_DUPLICATE',at+'/event','each kind once',event,'Present each event kind once.'))
    presented.add(event)
  })
  // Doc 32: every page can show on a compact display, so each orientation has a compact layout or one without a size.
  const pageLayouts = manifest.layouts.filter(layout => layout.footprint === 'page')
  if (pageLayouts.length) for (const orientation of ['landscape','portrait'] as const) {
    if (!pageLayouts.some(layout => (!layout.size || layout.size === 'compact') && (!layout.orientation || layout.orientation === orientation)))
      issues.push(issue('PAGE_COMPACT_REQUIRED','/layouts','a compact '+orientation+' page layout','none','Add a compact page layout, or one without a size, so the page fits small displays such as the 860 × 480 Pi panel.'))
  }
  manifest.layouts.forEach((layout,index) => {
    const footprint = layout.footprint
    const base = '/layouts/' + index
    function fail(code: string, path: string, expected: string, actual: string, hint: string) {
      issues.push({ ...issue(code,path,expected,actual,hint), footprint })
    }
    // Doc 29: a page layout may be split by orientation; one without an orientation serves both. Doc 32: and by size class.
    const page = footprint === 'page'
    if (layout.orientation && !page) fail('ORIENTATION_PAGE_ONLY',base+'/orientation','page layout',footprint,'Only page layouts choose an orientation. Tiles keep their footprint in both.')
    if (layout.size && !page) fail('SIZE_PAGE_ONLY',base+'/size','page layout',footprint,'Only page layouts choose a size class. A tile is sized by its footprint.')
    // Doc 35: a page never draws the tile surface; the host fills it with the page's wallpaper, the theme canvas or a shader.
    if (layout.background && !page) fail('BACKGROUND_PAGE_ONLY',base+'/background','page layout',footprint,'Only page layouts choose a background. A tile draws its surface.')
    if (page && layout.surface) fail('PAGE_SURFACE',base+'/surface','background',`surface: ${layout.surface}`,'A page draws no tile surface. Set the page\'s background to theme or a shader, or show its wallpaper.')
    if (page && layout.backdrop) fail('PAGE_BACKDROP',base+'/backdrop','background','a backdrop','Only tiles draw a backdrop. Set the page\'s background to theme or a shader, or show its wallpaper.')
    const orientations = page && !layout.orientation ? ['landscape','portrait'] : [layout.orientation]
    const keys = orientations.map(orientation => [footprint, layout.size, orientation].filter(Boolean).join(':'))
    if (keys.some(key => seen.has(key))) fail('DUPLICATE_FOOTPRINT',base+'/footprint','unique layout',[footprint,layout.size,layout.orientation].filter(Boolean).join(' '),'Remove the duplicate layout.')
    keys.forEach(key => seen.add(key))
    // Doc 36: no two tile layouts cover the same size, so the layout a size shows never depends on their order. An
    // author who wants another design at some size makes another widget.
    const spans = widgetFootprintSpans(footprint)
    if (spans.length) {
      const other = manifest.layouts.findIndex((item, at) => at < index && item.footprint !== footprint && widgetFootprintsOverlap(item.footprint, footprint))
      if (other >= 0) fail('FOOTPRINT_OVERLAP',base+'/footprint','sizes no other layout covers',`${footprint} overlaps ${manifest.layouts[other]!.footprint}`,
        'Give each size one layout: take the size out of one of them, or make a separate widget for the other design.')
    }
    if (layout.shape === 'capsule' && !(spans.length && spans.every(({ cols, rows }) => rows[1] === 1 || cols[1] === 1)))
      fail('CAPSULE_FOOTPRINT',base+'/shape','a one-row or one-column footprint',footprint,'Use a standard shape at this size, or declare the capsule only on 1-row or 1-column layouts (a range or list stays one row or one column).')
    // Doc 36: a scaleToFill node grows into its stack and scales its content, so it is the node's outermost modifier
    // (an outer one would keep its authored size) and never sits inside another (both would scale the same type).
    function scaled(value: unknown, path: string, inside: boolean): void {
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) return value.forEach((item,i) => scaled(item,path+'/'+i,inside))
      const modifiers = (value as WidgetNode).modifiers
      const at = Array.isArray(modifiers) ? modifiers.findIndex(m => m?.op === 'scaleToFill') : -1
      if (at >= 0) {
        if (inside) fail('SCALE_TO_FILL',path+'/modifiers/'+at,'one scaleToFill on a branch','scaleToFill inside scaleToFill','Scale the outer node only; everything inside it scales with it.')
        // layoutPriority and fixedSize draw nothing (doc 37), so they may follow it.
        else if (modifiers!.slice(at + 1).some(m => m?.op !== 'layoutPriority' && m?.op !== 'fixedSize')) fail('SCALE_TO_FILL',path+'/modifiers/'+at,'the last modifier','modifier '+(at+1)+' of '+modifiers!.length,'Put scaleToFill last, so the whole modified node grows into its stack.')
      }
      for (const [key,child] of Object.entries(value)) scaled(child,path+'/'+key,inside || at >= 0)
    }
    scaled(layout.root,base+'/root',false)
    scaled(layout.backdrop,base+'/backdrop',false)
    // Every declared slot is placed exactly once in each page layout, and only there.
    const placed = new Map<string, number>()

    /** A categorical paint (tone, strip): a slot 0–7, or a calendar colour (HAK-371), named or from a field. */
    function resolvePaint(expr: WidgetExpr, path: string, scope: Scope): Schema | undefined {
      if (typeof expr === 'string' && !isCalendarColor(expr))
        return void fail('FIELD_TYPE',path,'integer or calendar colour',JSON.stringify(expr),`Use a slot 0–7 or a calendar colour: ${calendarColors.join(', ')}.`)
      const field = resolve(expr,path,scope,['integer','string'])
      // A string field paints only when it can hold nothing but calendar colours, such as a calendar event's `color`.
      if (field?.type === 'string' && typeof expr === 'object' && !(field.enum?.length && field.enum.every(isCalendarColor)))
        return void fail('FIELD_TYPE',path,'integer or calendar colour','string',`Paint by a slot 0–7 or a calendar colour field such as $item.color.`)
      return field
    }
    function resolve(expr: WidgetExpr, path: string, scope: Scope, expected: string[]): Schema | undefined {
      let field: Schema | undefined
      if (typeof expr === 'object') {
        const [alias = '',...parts] = expr.ref.split('.')
        let available = true
        switch (alias) {
          case '$item': field = scope.item; available = !!field; break
          case '$settings': {
            const s = own(manifest.settings,parts.shift()!)
            if (s) field = settingType(s)
            break
          }
          case '$env': {
            const key = parts.shift()
            if (key === 'zoom') field = {type:'number'}
            else if (key === 'dark') field = boolean
            break
          }
          // Doc 27: read-only freshness for the widget (required inputs) and for each declared input.
          case '$status': {
            let key = parts.shift()
            if (key === 'inputs') key = own(manifest.inputs,parts.shift()!) ? parts.shift() : undefined
            if (key === 'stale' || key === 'unavailable' || key === 'loading') field = boolean
            else if (key === 'asOf') field = instantField
            // A failed command, for the whole tile only: the host's words ("No reply") and their tone (as v2's state line).
            else if (key === 'message' && parts.length === 0 && !expr.ref.startsWith('$status.inputs.')) field = {type:'string',maxLength:32,nullable:true} as Schema
            else if (key === 'tone' && parts.length === 0 && !expr.ref.startsWith('$status.inputs.')) field = {type:'string',enum:['warning','danger','neutral'],nullable:true} as Schema
            break
          }
          // Doc 31 §3: whether the Owner turned the tile surface off. Always false without a background setting.
          case '$surface': if (parts.shift() === 'bare') field = boolean; break
          // Doc 35: the tone of what the widget is drawn on (a page's wallpaper, the theme canvas, or its own tile), for
          // faces that pick their ink. Text already takes the matching theme.
          case '$background': {
            const key = parts.shift()
            if (key === 'tone') field = {type:'string',enum:['light','dark']} as Schema
            // HAK-548: the photo a page's Photos background shows, null without one.
            else if (key === 'photo') field = photoSchema
            break
          }
          // HAK-548: the photo the widget's photos setting shows now, null until there is one.
          case '$photo': available = photoSettings.length > 0; field = ownPhotoSchema; break
          // HAK-287: the host clock. Hand angles belong to scenes; every other field reads anywhere.
          case '$clock': {
            const clock = clockField(expr.ref)
            parts.length = 0
            if (clock && 'scene' in clock) available = false
            else if (clock?.type === 'array') field = { type:'array', maxItems:clock.length, items:{ type:'object',
              properties:Object.fromEntries(Object.entries(clock.items).map(([key,item]) => [key,clockSchema(item)])) } } as Schema
            else if (clock) field = clockSchema(clock)
            break
          }
          // Doc 29 and HAK-302: sunrise and sunset from the household location, no grant needed. Absent at the poles.
          case '$sun': {
            const sun = sunField(expr.ref)
            parts.length = 0
            if (sun?.type === 'instant') field = {...instantField, nullable:true}
            else if (sun) field = {...clockSchema(sun), nullable:true} as Schema
            break
          }
          // Doc 29: the resolved complication a slot style draws. The face never sees the complication's inputs.
          // Doc 29: the event a cover shows for. Only covers read it, and on a page it is absent.
          case '$event': available = covers && page; field = eventScope; break
          case '$complication': {
            available = !!scope.complication
            const key = parts.shift()
            if (key === 'text' || key === 'label' || key === 'icon') field = key === 'text' ? string : {...string,nullable:true}
            else if (key === 'shape') field = {type:'string',maxLength:8,enum:['inline','text']}
            else if (key === 'unavailable') field = boolean
            break
          }
          case '$list': {
            const key = parts.shift()
            available = !!scope.list || !!scope.rest || !!scope.time || (['count','total','mean'].includes(key!) && !!scope.counted)
            if (key === 'today') field = string
            else if (key === 'time' && scope.time) field = instantField
            else if (key === 'text' && scope.rest) field = string
            else if (key === 'remaining' && scope.rest) field = {type:'integer',minimum:1,nullable:true} as Schema
            else if (key === 'rest' && scope.rest) field = scope.rest
            else if (key === 'marked' && scope.marked) field = boolean
            else if (key === 'count' && scope.counted) field = {type:'integer',minimum:0} as Schema
            else if ((key === 'total' || key === 'mean') && scope.counted) field = {type:'number',nullable:true} as Schema
            else if ((key === 'low' || key === 'high') && scope.scale) field = scope.scale
            break
          }
          case '$group': available = !!scope.group; if (parts.shift() === 'key') field = scope.group; break
          case '$control': {
            available = !!scope.control
            const key = parts.shift()
            if (key === 'disabled' || key === 'pending') field = boolean
            else if (key === 'error') field = string
            else if (['value','actual','draft','target'].includes(key!)) field = scope.control
            break
          }
          default: {
            field = reportOf(alias); available = !alias.startsWith('$')
            // The previous period is read only when the input asks to compare (HAK-485); otherwise it would always be null.
            const input = own(manifest.inputs,alias)
            if (input?.history && !historyRequestAt(input,footprint)?.compare && (parts[0] === 'previous' || (parts[0] === 'summary' && ['previous','change','changePercent'].includes(parts[1]!)))) {
              fail('HISTORY_COMPARE',path,'an input that compares',alias,'Add compare: \'previous\' to the input\'s history request.')
              return
            }
          }
        }
        if (!available) {
          fail('SCOPE_INVALID',path, 'active lexical scope',alias,'Move the reference into its declaring body.')
          return
        }
        // A list's item by position, such as `zone.fanModes.0` (HAK-366): absent past the list's end, so it reads as nullable.
        for (const part of parts) field = field?.type === 'object' ? own(field.properties,part)
          : field?.type === 'array' && /^\d+$/.test(part) && Number(part) < (field.maxItems ?? Infinity) ? {...field.items,nullable:true} as Schema
          : undefined
        if (!field) {
          fail('FIELD_MISSING',path,expected.join(' or '),expr.ref,'Select a declared input and field or setting.')
          return
        }
      } else if (typeof expr === 'number') field = { type:Number.isInteger(expr) ? 'integer' : 'number',minimum:expr,maximum:expr }
      else field = typeof expr === 'boolean' ? boolean : string
      if (!expected.includes(field.type)) {
        fail(expected[0] === 'array' ? 'LIST_REQUIRED' : 'FIELD_TYPE',path,expected.join(' or '),field.type,'Select a compatible binding.')
        return
      }
      return field
    }

    /** The input a ref reads: inside a repeat over a list input's entries, `$item` is one entry of that input (HAK-482). */
    const ownerOf = (ref: string, scope: Scope) => {
      const alias = ref.split('.')[0]!
      return alias === '$item' && scope.entries ? scope.entries : alias
    }
    /** The list input whose resources a repeated body's items come from. */
    const entriesOf = (ref: WidgetRef) => entryList(manifest.inputs,ref.ref)
    /**
     * Controls sit outside styles and repeated content, except in a repeat over a list input's entries, where each cell's
     * control acts on its own entry (HAK-482). A list input's controls live only there.
     */
    const misplaced = (scope: Scope, input: string, path: string, type: string) => {
      // HAK-616, HAK-735: a fitted list's row may hold buttons and switches for the input the rows come from.
      if (scope.rows && !scope.control && !scope.decoration && (type === 'button' || type === 'toggle')) {
        if (scope.rows.scrolls) fail('LIST_CONTROL',path,'a list that stays still','a scrolling list','Rows with controls can\'t scroll by themselves. Use overflow: \'page\'.')
        else if (!scope.rows.keyed) fail('LIST_KEY',path,'a list with a key','no key','Give the list a key, the field that tells its rows apart, so a control\'s state follows its row.')
        else if (isListInput(own(manifest.inputs,input)) && scope.entries !== input) fail('ENTRY_CONTROL',path,'rows from '+input+'\'s resources',type,'A list input\'s controls act on one entry: list its entries, or a list it combines.')
        else if (scope.rows.input !== input) fail('ACTION_INPUT',path+'/action/input',scope.rows.input,input,'A control on a row acts on the input its rows come from.')
        else return false
        return true
      }
      if (scope.control || scope.group || scope.decoration || ((scope.item || scope.list) && scope.entries !== input)) {
        fail('NESTED_CONTROL',path,'noninteractive content',type,'Keep controls outside styles and repeated content, or repeat over a list input\'s entries.')
        return true
      }
      if (isListInput(own(manifest.inputs,input)) && scope.entries !== input) {
        fail('ENTRY_CONTROL',path,'a repeat over '+input+'.entries',type,'A list input\'s controls act on one entry: put them in a repeat over its entries.')
        return true
      }
      return false
    }
    function action(control: {action: WidgetAction; value: WidgetRef; arg: string; args?: Record<string,unknown>}, path: string, scope: Scope,
                    range?: Extract<WidgetNode,{type:'range'}>) {
      const {input,name} = control.action
      const contract = capability(input)
      const args = contract && own(contract.actions,name)?.args
      const arg = args && own(args.properties,control.arg)
      if (!args || !arg || args.required?.some(key => key !== control.arg && !own(control.args ?? {},key)) ||
          !(range ? numeric : ['boolean']).includes(arg.type)) {
        fail('ACTION_ARGUMENT',path+'/arg',range ? 'single numeric argument' : 'single boolean argument',
          input+'.'+name+'.'+control.arg,'Check the declared action, argument and required fields.')
      }
      if (ownerOf(control.value.ref,scope) !== input && !(scope.rows?.input === input && control.value.ref.startsWith('$item.'))) fail('ACTION_INPUT',path+'/value',input,control.value.ref,'Bind report and action to the same input.')
      if (range && arg && (arg.type === 'number' || arg.type === 'integer')) {
        if (!(range.max > range.min) || !isStep(range.max,range.min,range.step) ||
          (arg.type === 'integer' && ![range.min,range.max,range.step].every(Number.isSafeInteger)) ||
          range.min < (arg.minimum ?? -Infinity) || range.max > (arg.maximum ?? Infinity)) {
          fail('DOMAIN_MISMATCH',path+'/step','step and bounds within the command domain',String(range.step),'Use valid endpoints and an aligned step.')
        }
      }
    }

    /** The arguments a command gets besides a control's own value: literals, or fields of the row the control is on. */
    function argumentsOf(call: WidgetAction, given: Record<string,WidgetScalar | WidgetRef>, path: string, scope: Scope, value?: string) {
      const args = own(capability(call.input)?.actions ?? {},call.name)?.args
      // Arguments a row fills in are checked by type here, and by value when they are sent.
      const filled = Object.entries(given).filter((entry): entry is [string,WidgetRef] => typeof entry[1] === 'object')
      const literal = Object.fromEntries(Object.entries(given).filter(([,value]) => typeof value !== 'object'))
      const later = (key: string) => key === value || filled.some(([name]) => name === key)
      if (!args || (value !== undefined && own(given,value) !== undefined) || filled.some(([key]) => !own(args.properties,key)) ||
        !v2ValueValidator({...args,required:args.required?.filter(key => !later(key))}).safeParse(literal).success) {
        fail('ACTION_ARGUMENT',path+'/args','registered command arguments',Object.keys(given).join(', '),'Choose a matching command and its arguments.')
        return
      }
      for (const [key,value] of filled) {
        if (!scope.rows || !value.ref.startsWith('$item.')) {
          fail('ACTION_ARGUMENT',path+'/args/'+key,'a field of the row',value.ref,'An argument may read only the row its control is on. Give a literal elsewhere.')
          continue
        }
        const type = own(args.properties,key)!.type
        resolve(value,path+'/args/'+key,scope,type === 'number' ? numeric : [type])
      }
    }

    /**
     * A choice (HAK-294), on a tile or as a drawer row: its value, options and the device's names read one input, the
     * options are strings the command takes, and the command takes the option as its one string argument.
     */
    function checkChoice(n: WidgetChoiceOptions & {value: WidgetRef; action: WidgetAction; arg: string; show?: WidgetExpr}, path: string,
                         read: (expr: WidgetExpr, key: string, expected: string[]) => Schema | undefined, scope: Scope = {}) {
      const owner = n.action.input
      const args = own(capability(owner)?.actions ?? {},n.action.name)?.args
      const arg = args && own(args.properties,n.arg)
      if (!arg || args?.required?.some(k=>k!==n.arg) || arg.type!=='string')
        fail('ACTION_ARGUMENT',path+'/arg','single string argument',owner+'.'+n.action.name+'.'+n.arg,'Choose a command that takes the option as text.')
      const bound: [string, WidgetRef | undefined][] = [['value',n.value],['options',n.options],['reported/labels',n.reported?.labels],['reported/icons',n.reported?.icons]]
      for (const [key,ref] of bound)
        if (ref && ownerOf(ref.ref,scope)!==owner) fail('ACTION_INPUT',path+'/'+key,owner,ref.ref,'Bind the choice to one resource.')
      read(n.value,'value',['string'])
      const list = read(n.options,'options',['array'])
      if (list?.type==='array' && (list.items.type!=='string' || (arg?.type==='string' && arg.enum &&
        (!list.items.enum || list.items.enum.some(choice=>!arg.enum?.includes(choice))))))
        fail('DOMAIN_MISMATCH',path+'/options','allowed strings','incompatible options','Use the registered options.')
      for (const key of ['labels','icons'] as const) {
        const ref = n.reported?.[key]
        if (!ref) continue
        const map = read(ref,'reported/'+key,['map'])
        if (map?.type==='map' && map.values.type!=='string') fail('FIELD_TYPE',path+'/reported/'+key,'map of strings',map.values.type,'Bind a map of text keyed by option.')
      }
      // HAK-352: the Owner's order and icons read a list and an optionIcons setting.
      for (const [key, kind, type] of [['order','list','array'],['icons','optionIcons','map']] as const) {
        const ref = n.owner?.[key]
        if (!ref) continue
        const [scope, name = ''] = ref.ref.split('.')
        if (scope !== '$settings' || own(manifest.settings, name)?.kind !== kind || ref.ref.split('.').length !== 2)
          fail('OWNER_SETTING',path+'/owner/'+key,'a '+kind+' setting',ref.ref,'Read the Owner\'s '+(key === 'order' ? 'options' : 'icons')+' from a '+kind+' setting.')
        else read(ref,'owner/'+key,[type])
      }
      if (typeof n.show==='object') {
        const show = read(n.show,'show',['string'])
        if (show?.type==='string' && show.enum?.some(value=>!['label','icon','both'].includes(value)))
          fail('DOMAIN_MISMATCH',path+'/show','label, icon or both',show.enum.join(', '),'Offer only label, icon and both.')
      }
    }

    let expanded = 0
    let fittingGroups = 0
    let moreButtons = 0
    // HAK-616: the paged lists and the pager of the variant being checked.
    let pagedLists = 0
    let pager: string | undefined
    let graphicsCost = sceneCost()
    const palette = Object.keys(manifest.palette ?? {})
    function visit(n: WidgetNode, path: string, scope: Scope, copies = 1, depth = 1) {
      if (expanded > developmentEnvelope.expanded) return
      expanded += copies * (1 + (n.modifiers?.length ?? 0))
      if (depth > developmentEnvelope.depth || !Number.isSafeInteger(expanded) || expanded > developmentEnvelope.expanded) {
        issues.push({...error('COST_LIMIT',path,'bounded nesting and expanded nodes',`depth ${depth}, nodes ${expanded}`,'Reduce nesting and list limits.'),phase:'presentation',footprint})
        return
      }
      const read = (expr: WidgetExpr, key: string, expected: string[]) => resolve(expr,path+'/'+key,scope,expected)
      n.modifiers?.forEach((m,i) => {
        if (m.op === 'tone') resolvePaint(m.index,path+'/modifiers/'+i+'/index',scope)
        if (m.op === 'overlay' || m.op === 'over') visit(m.content,path+'/modifiers/'+i+'/content',{...scope,decoration:true,lines:m.op === 'over' && !!m.each},copies * (m.op === 'over' && m.each ? 4 : 1),depth+1)
        if (m.op === 'opensCover') {
          const at = path+'/modifiers/'+i
          if (!isEventKind(m.event)) issues.push({...error('EVENT_UNKNOWN',at+'/event','a host event kind',m.event,'Name a host event kind, such as media.playing.'),phase:'presentation',footprint})
          else if (!own(manifest.inputs,m.input)) issues.push({...error('UNKNOWN_INPUT',at+'/input','a declared input',m.input,'Name the input whose resource raises the event.'),phase:'presentation',footprint})
          else if (manifest.inputs[m.input]!.capability !== displayEventKinds[m.event].capability)
            issues.push({...error('EVENT_INPUT',at+'/input',displayEventKinds[m.event].capability,manifest.inputs[m.input]!.capability,'Name an input of the event’s capability.'),phase:'presentation',footprint})
        }
      })
      const conditions = (list: WidgetPredicate[] | undefined, key: string, within = scope) => { for (const [index, item] of (list ?? []).entries()) {
        if ('any' in item) { conditionsAt(item.any,key+'/'+index+'/any',within); continue }
        check(item,key+'/'+index,within)
      } }
      const conditionsAt = (list: WidgetFieldPredicate[], key: string, within = scope) => list.forEach((item,index) => check(item,key+'/'+index,within))
      const check = (condition: WidgetFieldPredicate, key: string, scope: Scope) => {
        const at = path+'/'+key+'/field'
        if ('includes' in condition) {
          const list = resolve(condition.field,at,scope,['array'])
          const type = typeof condition.includes
          if (list?.type === 'array' && !(type === list.items.type || type === 'number' && list.items.type === 'integer'))
            fail('FIELD_TYPE',at,type,list.items.type,'Match the array item type.')
        } else if ('above' in condition || 'below' in condition) {
          resolve(condition.field,at,scope,numeric)
          const bound = 'above' in condition ? condition.above : condition.below
          if (typeof bound === 'object') resolve(bound,path+'/'+key+('above' in condition ? '/above' : '/below'),scope,numeric)
        } else if ('among' in condition) {
          resolve(condition.field,at,scope,['string',...numeric])
          // A text of words, or a list setting's items (HAK-388).
          resolve(condition.among,path+'/'+key+'/among',scope,['string','array'])
        } else if ('after' in condition || 'before' in condition) {
          resolve(condition.field,at,scope,['string'])
          resolve('after' in condition ? condition.after : condition.before,path+'/'+key+('after' in condition ? '/after' : '/before'),scope,['string'])
        } else if ('days' in condition) {
          resolve(condition.field,at,scope,['string'])
          if (typeof condition.days === 'object') resolve(condition.days,path+'/'+key+'/days',scope,['integer'])
        } else if ('equals' in condition) {
          const type = typeof condition.equals
          resolve(condition.field,at,scope,type === 'number' ? numeric : [type])
        } else resolve(condition.field,at,scope,[...scalar,'array','object','map'])
      }
      conditions(n.when,'when')
      if ((n.type === 'text' || n.type === 'value' || n.type === 'icon') && n.paint !== undefined && !textKeyPaints.includes(n.paint) && !palette.includes(n.paint))
        fail('DEFINITION_MISSING',path+'/paint','accent, accentSecondary or a palette colour',n.paint,'Use accent, accentSecondary or add the colour to the palette.')
      if (n.type === 'range') conditions(n.travel,'travel')
      if (n.type === 'choice') conditions(n.selected,'selected')
      if (n.type === 'button') {
        conditions(n.busy,'busy')
        conditions(n.disabled,'disabled')
        for (const key of ['look','size','color','confirm','busy','disabled'] as const)
          if (n[key] !== undefined && !n.shape) fail('INVALID_SHAPE',path+'/'+key,'a button with a shape','no shape','Give the button a shape: round, pill or wide.')
        if (n.shape && (n.emphasis || n.plain || n.outset)) fail('INVALID_SHAPE',path,'look','emphasis, plain or outset','A button with a shape is styled by look: accent, regular, quiet or danger.')
        if (n.color !== undefined && n.look !== 'accent') fail('INVALID_SHAPE',path+'/color',"look: 'accent'",n.look ?? 'regular','Only an accent button takes a colour.')
        if (n.color !== undefined && !palette.includes(n.color)) fail('DEFINITION_MISSING',path+'/color','a palette colour',n.color,'Add the colour to the palette.')
      }
      switch (n.type) {
        case 'scene':
          checkScene(n,path,copies,graphicsCost,palette,fail,(code,at,expected,actual,hint) => {
            issues.push({...error(code,at,expected,actual,hint),phase:'presentation',footprint})
          }, (ref,at,expected) => resolve(ref,at,scope,expected), !!scope.lines)
          break
        case 'chart':
          checkChart(n,path,copies,graphicsCost,palette,fail,(code,at,expected,actual,hint) => {
            issues.push({...error(code,at,expected,actual,hint),phase:'presentation',footprint})
          }, (source,at) => {
            const list = resolve({ref:source.ref},at,scope,['array'])
            if (!list) return
            // Inside a repeat over a history list input's entries, `$item.<list>` is that entry's own history (P-HAK-18).
            const alias = ownerOf(source.ref,scope)
            const input = own(manifest.inputs,alias)
            const history = input && isHistoryCapability(input.capability)
              ? { kind: historyCapabilityKind[input.capability], request: historyRequestAt(input,footprint) } : undefined
            if (source.each === undefined) return { list, history }
            // HAK-481: one series per entry of a list input, from the list each entry holds at `each`.
            const each = list.type === 'array' && list.items.type === 'object' && entriesOf({ref:source.ref}) ? own(list.items.properties,source.each) : undefined
            if (each?.type !== 'array') {
              fail('CHART_EACH',at.replace(/\/ref$/,'/each'),'a list field of a list input\'s entries',source.ref+' '+source.each,
                'Name a list input\'s entries as the source and the list each entry holds, such as samples.')
              return
            }
            return { list: each, history, repeat: list.type === 'array' ? list.maxItems : 1 }
          }, (ref,at,expected) => ref.ref.startsWith('$settings.') ? resolve(ref,at,scope,expected)
            : (fail('CHART_SETTING',at,'a widget setting',ref.ref,'Read the limit, goal or scale from one of the widget\'s settings.'), undefined))
          break
        // The More button opens the host-drawn drawer (ADR-039): one per layout, never inside a control or a list.
        case 'more':
          if (scope.control || scope.item || scope.group || scope.list || scope.decoration)
            fail('NESTED_CONTROL',path,'top-level control',n.type,'Keep the More button outside controls, styles and repeated content.')
          else if (!manifest.drawer) fail('DRAWER_MISSING',path,'a drawer','none','Declare a drawer for the More button to open.')
          else if (++moreButtons > 1) fail('MORE_BUDGET',path,'one More button','another','Keep one More button per layout.')
          break
        case 'pager':
          if (scope.control || scope.item || scope.group || scope.list || scope.decoration)
            fail('NESTED_CONTROL',path,'top-level control',n.type,'Keep the pager outside controls, styles and lists.')
          else if (!pager) pager = path
          else fail('PAGER_LIST',path,'one pager','another','Keep one pager per layout.')
          break
        case 'disc':
          if (n.lit !== undefined) read(n.lit,'lit',['boolean'])
          if (n.ring !== undefined) read(n.ring,'ring',numeric)
          visit(n.content,path+'/content',{...scope,decoration:true},copies,depth+1)
          break
        case 'slot': {
          if (!page) { fail('SLOT_PAGE_ONLY',path,'page layout',footprint,'Place complication slots on a page layout.'); break }
          if (!own(manifest.slots ?? {},n.slot)) { fail('SLOT_UNKNOWN',path+'/slot','a declared slot',n.slot,'Declare the slot in the manifest’s slots.'); break }
          if (scope.list || scope.control || scope.complication || scope.dialog) { fail('SLOT_SCOPE',path,'page content',n.type,'Keep slots out of lists, controls, dialogs and other slots.'); break }
          placed.set(n.slot,(placed.get(n.slot) ?? 0) + (scope.alternative ? 0 : 1))
          if (!scope.alternative && placed.get(n.slot)! > 1) fail('SLOT_DUPLICATE',path,'one placement',n.slot,'Place each slot once per layout.')
          if (n.style) visit(n.style,path+'/style',{...scope,complication:true,decoration:true},copies,depth+1)
          break
        }
        case 'countdown': case 'coverAction':
          if (!covers || !page) { fail('COVER_ONLY',path,'a cover’s page layout',n.type,'Host-owned cover nodes need presents and a page layout.'); break }
          if (n.type === 'countdown' && n.typography) checkFont(n.typography,path+'/typography',fail)
          if (n.type === 'coverAction' && n.style) visit(n.style,path+'/style',{...scope,decoration:true},copies,depth+1)
          break
        case 'span':
          for (const key of ['from','to','min','max'] as const) read(n[key],key,numeric)
          break
        case 'progress':
          read(n.value,'value',numeric)
          read(n.total,'total',numeric)
          if (n.at) read(n.at,'at',['string'])
          if (n.running) {
            const type = typeof n.running.equals
            read(n.running.field,'running/field',type === 'number' ? numeric : [type])
          }
          // A scrubbing bar is a control (HAK-312): it sends the position, in seconds, as its one numeric argument.
          if (n.seek) {
            if (!misplaced(scope,n.seek.action.input,path+'/seek','progress'))
              action({action:n.seek.action,value:n.value,arg:n.seek.arg},path+'/seek',scope,{type:'range',value:n.value,action:n.seek.action,arg:n.seek.arg,label:'Position',min:0,max:1,step:1})
            conditions(n.seek.when,'seek/when')
          }
          break
        case 'grid': {
          const occupied = new Set<number>()
          n.cells.forEach(({row,column,rowSpan,columnSpan,child},i) => {
            const at = path+'/cells/'+i
            if (row+rowSpan-1 > n.rows.length || column+columnSpan-1 > n.columns.length) {
              fail('GRID_BOUNDS',at,'declared tracks','out of bounds','Reduce the cell span.')
              return
            }
            for (let r=row; r<row+rowSpan; r++) for (let c=column; c<column+columnSpan; c++) {
              const key = r * 41 + c
              if (occupied.has(key)) {
                fail('GRID_OVERLAP',at,'unused track','overlap','Move the cell.')
                return
              }
              occupied.add(key)
            }
            visit(child,at+'/child',scope,copies,depth+1)
          })
          break
        }
        case 'alternatives': {
          if (++fittingGroups > 1 || scope.alternative || scope.list || scope.decoration) fail('FIT_BUDGET',path,'single fit group','nested group','Flatten fit alternatives.')
          const required = (root: WidgetNode) => {
            const keys:string[] = []
            function walk(item:WidgetNode) {
              if ('action' in item) keys.push(JSON.stringify([item.action.input,item.action.name,item.arg,item.value,item.type === 'range' ? item.tap?.action.name : undefined]))
              else if (item.priority && item.priority !== 'required') return
              else if (item.type === 'value') keys.push(JSON.stringify([item.value,item.format]))
              else if (item.type === 'scene') keys.push(JSON.stringify([item.equivalent,item.unit]))
              else if (item.type === 'chart') keys.push(JSON.stringify(['chart',item.summary,Object.values(item.sources).map(s => s.ref).sort()]))
              else if (item.type === 'text') keys.push(item.role ?? 'body')
              else if ('children' in item) item.children.forEach(walk)
              else if (item.type === 'grid') item.cells.forEach(cell => walk(cell.child))
            }
            walk(root)
            return JSON.stringify(keys.sort())
          }
          const signature = required(n.children[0]!)
          // Only one alternative shows, so each may have its own More button.
          const buttons = moreButtons
          let most = buttons
          n.children.forEach((child,i) => {
            if (required(child) !== signature) fail('REQUIRED_CONTENT',path+'/children/'+i,'same required roles','different roles','Retain required values and actions.')
            moreButtons = buttons
            visit(child,path+'/children/'+i,{...scope,alternative:true},copies,depth+1)
            most = Math.max(most,moreButtons)
          })
          moreButtons = most
          break
        }
        case 'column': case 'row':
          n.children.forEach((child,i) => visit(child,path+'/children/'+i,scope,copies,depth+1))
          break
        case 'image': {
          // An extension's own image, by name: the release check makes sure it is the extension's and that it ships it.
          const picture = typeof n.source === 'string' ? undefined : read(n.source,'source',['string'])
          // Displays load a picture only through the server, which serves the fields a capability marks as pictures.
          if (picture && !(picture.type === 'string' && picture.format === 'picture'))
            fail('PICTURE_FIELD',path+'/source',"a string field with format: 'picture'",(n.source as WidgetRef).ref,"Add format: 'picture' to the field in its capability.")
          visit(n.fallback,path+'/fallback',{...scope,decoration:true},copies,depth+1)
          break
        }
        case 'text':
          if (n.typography) checkFont(n.typography,path+'/typography',fail)
          // Text may show a clock number (day, year, week) as plain digits; use a value to format other numbers.
          if (typeof n.text === 'object' && 'join' in n.text) n.text.parts.forEach((part,i) => read(part,'text/parts/'+i,['string']))
          else read(n.text,'text',typeof n.text === 'object' && n.text.ref.startsWith('$clock.') ? ['string','integer'] : ['string'])
          break
        case 'icon':
          if (typeof n.name === 'object' && 'map' in n.name) {
            // Weather glyphs come from the host's map: the field must carry weather.forecast.v1 conditions.
            const field = read({ref:n.name.ref},'name',['string'])
            const values = field?.type === 'string' ? field.enum : undefined
            if (field?.type === 'string' && (!values || values.some(value => !weatherConditions.includes(value as never))))
              fail('ICON_MAP',path+'/name','weather condition field',values ? values.join('|') : 'free text','Map a condition field of a weather forecast.')
          } else if (typeof n.name === 'object') read(n.name,'name',['string'])
          if (n.spin !== undefined) read(n.spin,'spin',['boolean'])
          if (n.filled !== undefined) read(n.filled,'filled',['boolean'])
          break
        case 'strip': resolvePaint(n.index,path+'/index',scope); break
        case 'value': {
          const time = n.format === 'day' || n.format === 'time' || n.format === 'relativeDay' || n.format === 'relativeTime'
            || n.format === 'hour' || n.format === 'hourOfDay' || n.format === 'weekday' || n.format === 'duration' && !!n.direction
          if (n.format !== 'duration' && (n.direction || n.style)) fail('DURATION_FORMAT',path+'/'+(n.direction ? 'direction' : 'style'),"format: 'duration'",n.format ?? 'no format','Only a duration has a direction and a style.')
          if (n.typography) checkFont(n.typography,path+'/typography',fail)
          if (n.unitTypography) checkFont(n.unitTypography,path+'/unitTypography',fail)
          read(n.value,'value',time ? ['string'] : n.format === 'number' || n.format === 'duration' || n.digits !== undefined ? numeric : scalar)
          if (n.unit !== undefined) read(n.unit,'unit',['string'])
          if (n.allDay !== undefined) read(n.allDay,'allDay',['boolean'])
          if (n.fallbackDigits !== undefined) read(n.fallbackDigits,'fallbackDigits',['integer'])
          if (n.digits !== undefined) {
            const digits = read(n.digits,'digits',['integer'])
            if (digits?.type === 'integer' && ((digits.minimum ?? -2) < (n.fallbackDigits===undefined ? 0 : -1) || (digits.maximum ?? Infinity) > 20)) {
              fail('DOMAIN_MISMATCH',path+'/digits',n.fallbackDigits===undefined ? '0–20' : '−1–20','outside formatter bounds','Constrain the precision.')
            }
          }
          break
        }
        case 'button': case 'stepper': case 'toggle': case 'range': {
          if (misplaced(scope,n.action.input,path,n.type)) break
          const field = n.value && read(n.value,'value',n.type === 'button' ? scalar :n.type==='stepper' && 'choices' in n.domain ? ['string'] :
            n.type === 'range' || n.type==='stepper' ? numeric : ['boolean'])
          if (n.type==='stepper') {
            const owner = n.action.input
            const args = own(capability(owner)?.actions ?? {}, n.action.name)?.args
            const arg = args && own(args.properties,n.arg)
            const refs = [n.value,...Object.values(n.domain)]
            if (refs.some(v=>typeof v!=='number' && (ownerOf(v.ref,scope)!==owner || v.ref.split('.').length!==2)))
              fail('ACTION_INPUT',path,owner,'incompatible domain','Bind the control to one resource.')
            if (!arg || args?.required?.some(k=>k!==n.arg) || !('choices' in n.domain ? arg.type==='string' : numeric.includes(arg.type)))
              fail('ACTION_ARGUMENT',path+'/arg','matching single argument',n.arg,'Choose a matching command.')
            if ('choices' in n.domain) {
              const list = read(n.domain.choices,'domain/choices',['array'])
              if (list?.type==='array' && (list.items.type!=='string' || (arg?.type==='string' && arg.enum &&
                (!list.items.enum || list.items.enum.some(choice=>!arg.enum?.includes(choice))))))
                fail('DOMAIN_MISMATCH',path+'/domain','allowed strings','incompatible choices','Use the registered choices.')
            } else {
              for (const [k,v] of Object.entries(n.domain)) read(v,'domain/'+k,numeric)
              const { min,max,step } = n.domain
              if (typeof min==='number' && typeof max==='number' && typeof step==='number')
                action(n,path,scope,{...n,type:'range',min,max,step})
            }
            for (const part of ['decrement','increment'] as const)
              if (n[part]) visit(n[part],path+'/'+part,{...scope,control:field ?? boolean},copies,depth+1)
          } else if (n.type === 'button') {
            argumentsOf(n.action,n.sendValue !== undefined ? {[n.arg!]:n.sendValue} : n.args ?? {},path,scope)
            if (n.value && ownerOf(n.value.ref,scope) !== n.action.input)
              fail('ACTION_INPUT',path+'/value',n.action.input,n.value.ref,'Bind report and action to the same input.')
          } else {
            action(n,path,scope,n.type === 'range' ? n : undefined)
            if (n.type === 'toggle' && n.args) argumentsOf(n.action,n.args,path,scope,n.arg)
          }
          if (n.type === 'range') {
            if (n.meter !== undefined) read(n.meter,'meter',['boolean'])
            for (const [name, bound] of Object.entries(n.limits ?? {})) {
              read(bound,'limits/'+name,numeric)
              if (ownerOf(bound.ref,scope) !== n.action.input)
                fail('ACTION_INPUT',path+'/limits/'+name,n.action.input,bound.ref,'Bind the limits to the same resource as the range.')
            }
          }
          if (n.type === 'range' && n.tap) {
            if (n.tap.action.input !== n.action.input) fail('ACTION_INPUT',path+'/tap/action/input',n.action.input,n.tap.action.input,'Bind the tap to the same resource as the range.')
            read(n.tap.value,'tap/value',['boolean'])
            action(n.tap,path+'/tap',scope)
          }
          if (n.type==='range' && n.tapStyle) {
            if (!n.tap) fail('ACTION_INPUT',path+'/tapStyle','tap action','absent','Declare the action for fallback content.')
            visit(n.tapStyle,path+'/tapStyle',{...scope,control:boolean},copies,depth+1)
          }
          if (n.style) visit(n.style,path+'/style',{...scope,control:field ?? boolean},copies,depth+1)
          if (n.type==='range' && n.chip) {
            // The chip sits beside the drag surface, not inside it, so it is an ordinary top-level button.
            if (n.chip.type!=='button') fail('INVALID_SHAPE',path+'/chip','button',n.chip.type,'Use a button for the corner chip.')
            else visit(n.chip,path+'/chip',scope,copies,depth+1)
          }
          break
        }
        case 'choice': {
          if (misplaced(scope,n.action.input,path,n.type)) break
          checkChoice(n,path,read,scope)
          break
        }
        case 'dateGrid': case 'dayColumns': {
          if (scope.control || scope.list || scope.decoration) fail('NESTED_LIST',path,'standalone calendar view',n.type,'Move the calendar view outside repeated or styled content.')
          const [alias = '', field] = n.source.ref.split('.')
          const input = own(manifest.inputs,alias)
          if (!input || input.capability !== calendarRangeCapability || field !== 'events' || n.source.ref.split('.').length !== 2) {
            fail('CALENDAR_SOURCE',path+'/source','<calendar range input>.events',n.source.ref,'Draw calendar views from the events of a calendar range input.')
            break
          }
          const source = read(n.source,'source',['array'])
          if (source?.type !== 'array') break
          if (n.type === 'dateGrid' && input.range && !['month','twoMonths'].includes(input.range.span))
            fail('CALENDAR_SPAN',path+'/source','month or twoMonths',input.range.span,'Request a month range for a month grid.')
          if (n.type === 'dateGrid' && n.month !== undefined && typeof n.month !== 'number') read(n.month,'month',['integer'])
          const inner = {...scope,list:true,item:source.items}
          const cells = n.type === 'dateGrid' ? 42 : n.days
          const slots = n.slots ?? (n.type === 'dateGrid' ? 2 : 3)
          if (n.chip) visit(n.chip,path+'/chip',inner,copies * cells * slots,depth+1)
          if (n.type === 'dayColumns') {
            if (n.item) visit(n.item,path+'/item',inner,copies * Math.min(source.maxItems, n.days * 4),depth+1)
            if (n.empty) visit(n.empty,path+'/empty',{...scope,list:true},copies * n.days,depth+1)
          }
          break
        }
        case 'timeline': {
          if (scope.control || scope.list || scope.decoration) fail('NESTED_LIST',path,'standalone timeline',n.type,'Move the timeline outside repeated or styled content.')
          const source = read(n.source,'source',['array'])
          if (source?.type !== 'array') break
          const inner = {...scope,list:true,item:source.items}
          resolve(n.start,path+'/start',inner,['string'])
          resolve(n.end,path+'/end',inner,['string'])
          conditions(n.filter,'filter',inner)
          // A day can widen to its 24 hours.
          const marks = Math.ceil((n.around ? n.around.before + n.around.after : 1440) / (n.every ?? 60)) + 1
          if (marks > widgetTimelineMarks) fail('TIMELINE_MARKS',path+'/every',`at most ${widgetTimelineMarks} marks`,String(marks),'Draw marks further apart, or a shorter time.')
          const items = copies * Math.min(source.maxItems,widgetTimelineItems)
          visit(n.item,path+'/item',inner,items,depth+1)
          if (n.brief) visit(n.brief,path+'/brief',inner,items,depth+1)
          if (n.mark) visit(n.mark,path+'/mark',{...scope,decoration:true,time:true},copies * Math.min(marks,widgetTimelineMarks),depth+1)
          if (n.now) visit(n.now,path+'/now',{...scope,decoration:true},copies,depth+1)
          break
        }
        case 'columns': {
          if (scope.control || scope.list || scope.decoration) fail('NESTED_LIST',path,'standalone list',n.type,'Move the list outside repeated or styled content.')
          const source = read(n.source,'source',['array'])
          if (source?.type !== 'array') break
          const columnItems = source.items as Schema & { properties?: Record<string, Schema> }
          if (n.ahead && !(columnItems.properties && Object.hasOwn(columnItems.properties,'time')))
            fail('AHEAD_TIME',path+'/ahead','items with a time','no time field','Only lists whose items carry a time can keep the days ahead.')
          visit(n.item,path+'/item',{...scope,list:true,item:source.items},copies * Math.min(source.maxItems,n.limit),depth+1)
          break
        }
        case 'repeat': {
          if (scope.control || scope.list || scope.decoration) fail('NESTED_LIST',path,'standalone list',n.type,'Move the list outside repeated or styled content.')
          const source = read(n.source,'source',['array'])
          if (source?.type !== 'array') break
          const items = source.items as Schema & { properties?: Record<string, Schema> }
          // A scale reads two numeric fields of the items; ahead needs each item's time.
          let scale: Schema | undefined
          if (n.scale) for (const key of [n.scale.low, n.scale.high]) {
            const field = items.properties && Object.hasOwn(items.properties, key) ? items.properties[key] : undefined
            if (!field || !['number','integer'].includes(String(field.type))) fail('SCALE_FIELD',path+'/scale','numeric item field',key,'Name two numeric fields of the list items.')
            else scale = {...field, nullable:true} as Schema
          }
          if (n.ahead && !(items.properties && Object.hasOwn(items.properties,'time')))
            fail('AHEAD_TIME',path+'/ahead','items with a time','no time field','Only lists whose items carry a time can keep the days ahead.')
          // A sort reads one numeric field of the items, in a fixed order or the order a setting names (HAK-490).
          if (n.sort) {
            const field = items.properties && Object.hasOwn(items.properties, n.sort.by) ? items.properties[n.sort.by] : undefined
            if (!field || !['number','integer'].includes(String(field.type))) fail('SORT_FIELD',path+'/sort/by','numeric item field',n.sort.by,'Sort by a numeric field of the list items.')
            if (typeof n.sort.order === 'object') resolve(n.sort.order,path+'/sort/order',scope,['string'])
          }
          if (n.distinct) {
            const field = items.properties && Object.hasOwn(items.properties, n.distinct) ? items.properties[n.distinct] : undefined
            if (!field || !['string','number','integer'].includes(String(field.type))) fail('DISTINCT_FIELD',path+'/distinct','a text or number field of the items',n.distinct,'Name a text or number field of the list items.')
          }
          if (n.sum) {
            const field = items.properties && Object.hasOwn(items.properties, n.sum) ? items.properties[n.sum] : undefined
            if (!field || !['number','integer'].includes(String(field.type))) fail('SUM_FIELD',path+'/sum','numeric item field',n.sum,'Sum a numeric field of the list items.')
          }
          if (n.columns && n.axis === 'horizontal') fail('REPEAT_COLUMNS',path+'/columns','a vertical list','horizontal','Columns lay out a vertical list row by row.')
          const counted = !!(n.count || n.sum)
          if (n.count) conditions(n.count,'count',{...scope,list:true,item:source.items,entries:entriesOf(n.source)})
          visit(n.item,path+'/item',{...scope,list:true,rest:undefined,item:source.items,scale,entries:entriesOf(n.source),counted},copies * Math.min(source.maxItems,n.limit),depth+1)
          conditions(n.filter,'filter',{...scope,list:true,item:source.items,entries:entriesOf(n.source)})
          if (n.remainder) visit(n.remainder,path+'/remainder',{...scope,rest:source},copies,depth+1)
          if (n.leading) visit(n.leading,path+'/leading',{...scope,counted},copies,depth+1)
          if (n.empty) visit(n.empty,path+'/empty',scope,copies,depth+1)
          // A separator reads the scope outside the list, like leading, and is drawn once between each pair of items.
          if (n.separator) visit(n.separator,path+'/separator',{...scope,decoration:true},copies * Math.max(1,Math.min(source.maxItems,n.limit) - 1),depth+1)
          break
        }
        case 'fitList': {
          if (scope.control || scope.list || scope.decoration) fail('NESTED_LIST',path,'standalone list',n.type,'Move the list outside repeated or styled content.')
          const source = read(n.source,'source',['array'])
          if (source?.type !== 'array') break
          const inner = {...scope,list:true,item:source.items,entries:entriesOf(n.source),marked:!!n.mark}
          const repetitions = copies * Math.min(source.maxItems,n.limit)
          if (n.key) {
            const key = n.key.ref.startsWith('$item.') ? resolve(n.key,path+'/key',inner,['string','integer']) : undefined
            if (!n.key.ref.startsWith('$item.') || key?.nullable || (key?.type === 'string' && key.maxLength > maxRowKey))
              fail('LIST_KEY',path+'/key',`a row's own field, never null, up to ${maxRowKey} characters`,n.key.ref,'Name the field that tells rows apart, such as an id.')
          }
          if (n.overflow === 'page') {
            pagedLists++
            for (const key of ['groupBy','leading','emptyDay','remainder'] as const)
              if (n[key] !== undefined) fail('LIST_PAGE',path+'/'+key,'a plain list',key,'A list with pages has no day headings and no "N more" line.')
          }
          if (n.linger !== undefined && (!n.key || !n.filter))
            fail('LIST_LINGER',path+'/linger','key and filter',n.key ? 'no filter' : 'no key','Only a row that stops matching the filter lingers, and the key tells which one it was.')
          if (n.flow) {
            for (const key of ['overflow','groupBy','leading','emptyDay'] as const)
              if (n[key] !== undefined) fail('LIST_FLOW',path+'/'+key,'a plain list',key,'Rows that wrap have no headings, pages or scrolling.')
          } else if (n.gap !== undefined) fail('LIST_FLOW',path+'/gap',"flow: 'wrap'",'no flow','Only rows that wrap take a gap. Pad the row otherwise.')
          if (n.sortBy) resolve(n.sortBy,path+'/sortBy',inner,['string'])
          if (n.remainder) visit(n.remainder,path+'/remainder',{...scope,rest:source},copies,depth+1)
          if (n.emptyDay && (!n.leading || !n.groupBy)) fail('GROUP_HEADING',path+'/emptyDay','leading and groupBy','missing field','Provide a date heading and group key.')
          if (n.leading) visit(n.leading,path+'/leading',{...scope,list:true},copies,depth+1)
          if (n.emptyDay) visit(n.emptyDay,path+'/emptyDay',{...scope,list:true},copies,depth+1)
          if (n.where) resolve(n.where,path+'/where',inner,['boolean'])
          conditions(n.mark,'mark',{...inner,marked:false})
          conditions(n.pin,'pin',inner)
          conditions(n.filter,'filter',inner)
          if (n.days !== undefined) {
            if (!n.sortBy && !n.groupBy) fail('LIST_DAYS',path+'/days','sortBy or groupBy','missing field','Name the item date that days counts from.')
            if (typeof n.days !== 'number') resolve(n.days,path+'/days',scope,['integer'])
          }
          if (n.end) resolve(n.end,path+'/end',inner,['string'])
          const key = n.groupBy && resolve(n.groupBy,path+'/groupBy',inner,['string'])
          if (!!n.groupBy !== !!n.heading) fail('GROUP_HEADING',path,'groupBy and heading','missing pair','Supply both or neither.')
          if (n.heading && key) visit(n.heading,path+'/heading',{...scope,list:true,group:key},repetitions,depth+1)
          visit(n.row,path+'/row',{...inner,rows:{input:n.source.ref.split('.')[0]!,keyed:!!n.key,scrolls:n.overflow === 'scroll'}},repetitions,depth+1)
          if (n.empty) visit(n.empty,path+'/empty',{...scope,list:true},copies,depth+1)
          break
        }
      }
    }
    for (const variant of ['root','ambient','interactive'] as const) {
      expanded = 0
      fittingGroups = 0
      moreButtons = 0
      pagedLists = 0
      pager = undefined
      graphicsCost = sceneCost()
      const root = layout[variant]
      if (root) {
        placed.clear()
        visit(root,base+'/'+variant,{})
        if (pager && pagedLists !== 1) fail('PAGER_LIST',pager,"one list with overflow: 'page'",String(pagedLists),'A pager turns the pages of the one paged list in its layout.')
        // A slot inside an alternative counts as placed; fitting may drop it like any optional content.
        if (page) for (const name of Object.keys(manifest.slots ?? {})) {
          if (!placed.has(name))
            fail('SLOT_UNPLACED',base+'/'+variant,'slot '+name,'not placed','Place every declared slot in each page layout.')
        }
      }
    }
    // A lit tile (HAK-291): its conditions are checked as a node's, and its tint as a number, at the layout's lit paths.
    if (layout.lit) {
      const from = issues.length
      const { when, mixed, tint } = layout.lit
      visit({ type:'rule', axis:'horizontal', when },base+'/lit',{decoration:true})
      if (mixed) visit({ type:'rule', axis:'horizontal', when:mixed },base+'/lit/mixed',{decoration:true})
      if (tint) visit({ type:'strip', index:tint },base+'/lit/tint',{decoration:true})
      for (const item of issues.slice(from)) item.path = item.path.replace(base+'/lit/mixed/when/',base+'/lit/mixed/').replace(base+'/lit/tint/index',base+'/lit/tint')
    }
    // The attention tone (HAK-310): its conditions are checked as a node's, at the layout's attention path.
    if (layout.attention) {
      const from = issues.length
      visit({ type:'rule', axis:'horizontal', when:layout.attention },base+'/attention',{decoration:true})
      for (const item of issues.slice(from)) item.path = item.path.replace(base+'/attention/when/',base+'/attention/')
    }
    // The artwork surface (HAK-312): an image ref and its conditions, checked as an image node's at the layout's artwork path.
    // The condition tint (HAK-313): a string the host maps to a colour, checked as a mapped icon's name.
    if (layout.tint) visit({ type:'icon', name:{ ...layout.tint.value, map:layout.tint.map } },base+'/tint',{decoration:true})
    if (layout.artwork) {
      if (layout.artwork.tap && (layout.artwork.image.ref !== '$photo.image' || layout.artwork.fill !== 'image'))
        fail('ARTWORK_TAP',base+'/artwork/tap',"image: photo('image'), fill: 'image'",`${layout.artwork.image.ref}, ${layout.artwork.fill ?? 'tint'}`,'Only a tile that draws its photos setting can show the next photo.')
      const from = issues.length
      visit({ type:'image', source:layout.artwork.image, fallback:{ type:'rule', axis:'horizontal' }, ...(layout.artwork.when ? { when:layout.artwork.when } : {}) },base+'/artwork',{decoration:true})
      for (const item of issues.slice(from)) item.path = item.path.replace(base+'/artwork/source',base+'/artwork/image')
      const shade = issues.length
      if (layout.artwork.scrim) visit({ type:'rule', axis:'horizontal', when:layout.artwork.scrim },base+'/artwork/scrim',{decoration:true})
      for (const item of issues.slice(shade)) item.path = item.path.replace(base+'/artwork/scrim/when/',base+'/artwork/scrim/')
    }
    // Doc 35: a shader's colours are read as an image's source, a mapped icon's name (HAK-461) or a text would be.
    const shader = typeof layout.background === 'object' ? layout.background : undefined
    if (shader?.colors && !Array.isArray(shader.colors)) {
      const from = issues.length, { colors } = shader
      const [node, key]: [WidgetNode, string] = 'image' in colors ? [{ type:'image', source:colors.image, fallback:{ type:'rule', axis:'horizontal' } }, 'source']
        : colors.map ? [{ type:'icon', name:{ ...colors.color, map:colors.map } }, 'name'] : [{ type:'text', text:colors.color }, 'text']
      visit(node,base+'/background/colors',{decoration:true})
      for (const item of issues.slice(from)) item.path = item.path.replace(base+'/background/colors/'+key,base+'/background/colors/'+('image' in colors ? 'image' : 'color'))
    }
    // The backdrop sits under every variant and takes no input: it is checked once, as decoration, with its own budget.
    if (layout.backdrop) {
      expanded = 0
      fittingGroups = 0
      graphicsCost = sceneCost()
      visit(layout.backdrop,base+'/backdrop',{decoration:true})
    }
  })
  return issues
}
