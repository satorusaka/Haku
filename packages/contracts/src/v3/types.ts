// Capability wire contracts and widget package formats version independently.
import type { V2CapabilityRegistry } from '../v2-capabilities.ts'

import type { IconName } from '../icons.ts'
import type { PhotoSelection } from '../photos.ts'
import type { V3Scene } from './scene-types.ts'
import type { V3Chart } from './chart-types.ts'
import type { V3Font } from './fonts.ts'
export type { V3Font, V3FontFamily, V3FontWeight, V3FontWidth, V3NamedRoundness, V3NamedWeight, V3NamedWidth, V3Numerals, V3Roundness } from './fonts.ts'
/** How a changed value, icon or text arrives: `auto` (default) uses the host's motion for that role; `none` snaps, for values that change every second. */
export type V3Transition = 'auto' | 'none'
/** A curated family, weight, width and numerals (see `fonts.ts`), plus size, case, tracking, leading and trim. */
export type V3Typography = V3Font & {
  size?: number
  transform?: 'uppercase'
  /** Letter spacing: tight −0.02 em, normal, wide 0.04 em (captions), wider 0.12 em (spaced capitals). */
  tracking?: 'tight' | 'normal' | 'wide' | 'wider'
  /** Line height: tight 1.1 (big display numbers, as v2's), normal 1.25, relaxed 1.4. */
  leading?: 'tight' | 'normal' | 'relaxed'
  /**
   * `cap` trims the text box to the top of the capitals and the baseline, so big numerals fill their space and
   * neighbours line up with the ink. Leading does not apply to trimmed text.
   */
  trim?: 'cap'
}
export type V3Registry = V2CapabilityRegistry
export type V3Ref = { ref: string }
export type V3Expr = string | number | boolean | V3Ref
export type V3Action = { input: string; name: string }
/** A widget's hour cycle setting: the household's, or a 24-hour or 12-hour clock for this widget. */
export type V3HourCycleSetting = 'auto' | 'h23' | 'h12'
/** A colour setting's value: the household's key colour or a categorical colour. */
export type V3ColorSetting = 'key' | 'amber' | 'blue' | 'red' | 'green' | 'purple' | 'teal' | 'pink' | 'grey'
export type V3Setting =
  /**
   * `multiline` asks Studio for a text box that takes line breaks, for a note's body. `maxLength` caps the value in
   * characters, 1–4096 (default 512, as v2); Studio's field stops there and the server rejects a longer value.
   */
  | { kind: 'text'; default: string; label: string; multiline?: boolean; maxLength?: number }
  | { kind: 'number'; default: number; label: string; min: number; max: number; step: number }
  | { kind: 'toggle'; default: boolean; label: string }
  /** Lets an Owner turn the tile surface off (a bare tile). At most one per package. Off: no fill, rim, blur or shadow. */
  | { kind: 'background'; default: boolean; label: string }
  /** One of a fixed list, such as which month a calendar shows. Values are all strings or all numbers. */
  | { kind: 'choice'; default: string | number; label: string; options: { value: string | number; label: string }[] }
  /** Any Material Symbols Rounded name, picked in Studio's icon picker (HAK-305). An `icon` node draws it by `$settings` ref. */
  | { kind: 'icon'; default: IconName; label: string }
  /**
   * The widget's colour (P-HAK-18): `key` follows the household's key colour, or one of the categorical colours
   * (`calendarColors`). The host paints the widget's accent with it, so every `accent` paint, chart and pill follows.
   * At most one per package.
   */
  | { kind: 'color'; default: V3ColorSetting; label: string }
  /**
   * The widget's own clock (ADR-040, HAK-354): `auto` follows the household's Time format, `h23` and `h12` override it for
   * this widget's `$clock`, `$sun` and time values. At most one per package.
   */
  | { kind: 'hourCycle'; default: V3HourCycleSetting; label: string }
  /**
   * The options the Owner shows, in their order (HAK-352): up to `max` strings, drawn by a choice's `owner.order`. `options`
   * is an input's list of strings, such as a mode list's `modes`, or fixed options, which `offeredBy` (an input's list)
   * narrows to the ones the device offers. A list from an input may default to null: follow the device's options and order.
   */
  | { kind: 'list'; default: string[] | null; label: string; max: number; options: V3Ref | V3SettingOption[]; offeredBy?: V3Ref; names?: { shown: string; hidden: string } }
  /** An icon the Owner picks for each option of an input's list of strings (HAK-352), drawn by a choice's `owner.icons`. */
  | { kind: 'optionIcons'; default: Record<string, IconName>; label: string; options: V3Ref }
  /**
   * Photos the Owner chooses from a connection, such as Immich (HAK-548), with the same choices as a Photos background:
   * collections or single photos, how often they change and in which order. The host plays them and gives the widget the
   * one to show as `$photo`. Null until the Owner chooses. At most one per package.
   */
  | { kind: 'photos'; default: null; label: string }
/** A fixed option of a list setting: its value, its name in Studio and, optionally, its glyph there. */
export type V3SettingOption = { value: string; label: string; icon?: IconName }
/** A setting's value: a list setting holds strings (or null, following the device), an optionIcons setting a map, a photos setting a selection. */
export type V3SettingValue = V3Scalar | string[] | Record<string, string> | PhotoSelection | null
export type V3Track = { kind: 'fixed'; size: number } | { kind:'intrinsic' } | { kind:'flex'; weight:number }
export type V3Cell = { row:number; column:number; rowSpan:number; columnSpan:number; child:V3Node }
export type V3Modifier =
  /** Either `all`, or `horizontal` and `vertical` for different insets across and down (HAK-312). */
  | { op:'padding'; all?:number; horizontal?:number; vertical?:number }
  /** A size in units, or `fill`: take all the room the parent offers on that axis, as SwiftUI's `.frame(maxWidth: .infinity)` (HAK-455). */
  | { op:'frame'; width?:number | 'fill'; height?:number | 'fill' }
  /**
   * Round and clip the node. `concentric` (doc 31 §2b) takes the corner of its container (the tile, or the nearest
   * concentric ancestor) minus its inset from that container's edges, the same on every corner (a node flush with an
   * edge, per corner), floor 4, in the tile's corner shape.
   */
  | { op:'clip'; radius:number | 'concentric' }
  | { op:'background'; paint:'primary' | 'surface' | 'accent' | 'accentWash' }
  /**
   * A categorical paint for the node and its accent text: a slot 0–7, or a calendar colour such as `item.color` (HAK-371).
   * In tinted appearance it turns into the key colour, unless `tinted: 'keep'` keeps it, as calendar events do (HAK-439).
   * Scenes and charts inside it draw their `accent` paint in it, so a colour setting can paint a gauge (HAK-490).
   */
  | { op:'tone'; index:V3Expr; tinted?:'keep' }
  /**
   * Draw `content` over this node at a corner, `inset` in from it. `trailingTop` and `trailingBottom` place it just past
   * the trailing edge instead, `inset` away, aligned to the node's top or bottom (with `trim: 'cap'`, the cap top or
   * the baseline), such as AM/PM beside a time. An overlay never takes layout space, so the node doesn't move.
   */
  | { op:'overlay'; content:V3Node; anchor:V3OverlayAnchor; inset:number }
  /** Reach past the tile inset to the tile edge on these sides (doc 24). The tile still clips to its shape. */
  | { op:'bleed'; sides:V3BleedSides }
  /**
   * Tapping the node brings back the display's cover for `event` while that event's resource is the one bound to
   * `input`, such as a player's cover after someone swiped it away. Elsewhere, or with no such cover, it does nothing.
   */
  | { op:'opensCover'; event:string; input:string }
  /**
   * Take all the room the node's stack gives it, on both axes, and scale everything inside (type, gaps, frames, scenes)
   * by one factor so the node fills that room without spilling: as large as fits, from `min` (default 1, the authored
   * size) up to `max` (default 4) times the authored size. Author the node at its smallest size; it grows with the
   * tile, so a clock's digits fill a 2×2 and a 6×3 alike (doc 36). `align` places it across the room and
   * `vertical` down it (both default `center`), so a reading can sit on the foot of its tile. Outermost modifier only, and never inside another `scaleToFill`.
   */
  | { op:'scaleToFill'; min?:number; max?:number; align?:'start'|'center'|'end'; vertical?:'start'|'center'|'end' }
  /**
   * Doc 37: which part of a row gives way first when the row runs out of width. Every stack offers its children its own
   * width, and text, words and units shrink to what they are offered: the lowest priority first, down to nothing (text
   * ends in an ellipsis, a unit drops out whole). Text is 0 by default and a unit 1; icons, numbers and controls never
   * shrink. A higher number keeps its width longer, as SwiftUI's `layoutPriority`. From -3 to 3.
   */
  | { op:'layoutPriority'; value:number }
  /**
   * Doc 37: keep the node's natural width, whatever its stack offers, as SwiftUI's `fixedSize()`: big clock digits, a
   * line that must never truncate. If it doesn't fit, the fit check reports it.
   */
  | { op:'fixedSize' }
export type V3OverlayAnchor = 'topStart'|'topEnd'|'bottomStart'|'bottomEnd'|'trailingTop'|'trailingBottom'
export type V3BleedSides = 'all'|'horizontal'|'vertical'|'top'|'bottom'|'leading'|'trailing'
/** Named tile insets in reference px: tight 8, regular 14 (the default), loose 20; capsules add 2. */
export type V3Inset = 'tight'|'regular'|'loose'
export type V3Scalar = string | number | boolean
/**
 * A condition on one field: equal (or not), a list includes a value, present or absent, or a number above or below a
 * number or another numeric field, such as a group's `members.on` above 0 and below `members.total` (HAK-291).
 */
export type V3FieldPredicate = { field:V3Ref } & ({ equals:V3Scalar; not?:boolean } | { includes:V3Scalar } | { present:boolean } | { above:number|V3Ref; not?:boolean } | { below:number|V3Ref; not?:boolean }
  /**
   * The field's value is one of the words in a text, usually a text setting the Owner types, such as favourite bus
   * services "858, 85": words split on commas, semicolons and spaces, compared without case (HAK-346).
   */
  | { among:V3Ref; not?:boolean })
/** A condition list holds when all of its conditions do; `any` holds when one of its field conditions does (HAK-291). */
export type V3Predicate = V3FieldPredicate | { any: V3FieldPredicate[] }
export type V3Common = {
  when?: V3Predicate[]
  modifiers?: V3Modifier[]
  priority?: 'required' | 'preferred' | 'optional'
  accent?: boolean
  /** `false` keeps this node as drawn in the host's loading skeleton, such as a brand mark (doc 30). */
  redact?: false
}
export type V3Policy = {
  send: 'continuous' | 'release'
  feedback: 'optimistic' | 'confirmed'
}
type Control = {
  value: V3Ref
  action: V3Action
  arg: string
  label: string
  style?: V3Node
  policy?: V3Policy
}
export type V3Stack = {
  arrange?: {
    align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
    justify?: 'start' | 'center' | 'end' | 'between'
    gap?: number
    fill?: boolean
  }
}
/** Text emphasis: primary ink, secondary (label grey) or tertiary (quieter than secondary). Derived from the theme, including tinted paints. */
export type V3TextLevel = 'primary' | 'secondary' | 'tertiary'
/**
 * Paint text in a colour instead of its level's ink: `accent` is the key colour at full strength (the `accent` flag
 * mixes it towards the ink for small labels), `accentSecondary` the key in a secondary tone (the key mixed with the
 * secondary ink, such as a month beside its weekday), any other name is one of the package's palette colours. In tinted mode a
 * palette colour marked `tinted: 'key'` follows the key.
 */
export type V3TextPaint = string
export type V3Node = V3Common & (
  | V3Scene
  | V3Chart
  | ({ type: 'row' | 'column'; children: V3Node[]; align?:'baseline' } & V3Stack)
  /** The More button: opens the widget's host-drawn drawer (ADR-039). The host draws the glyph and names it. */
  | { type:'more'; /** As a button's: the glyph's own 24-unit box, its 44 px target reaching past it (HAK-312). */ outset?: boolean }
  /**
   * A round chip behind its content. `lit` true draws it lit, as v2's icon switch chip (HAK-291). `ring` draws v2's
   * progress ring just outside the chip (HAK-310): a 0–100 number fills it, null turns a quarter arc (no position).
   */
  | { type:'disc'; content:V3Node; lit?:V3Expr; ring?:V3Ref }
  | { type:'rule'; axis:'horizontal'|'vertical' }
  /**
   * A track position. `times` draws v2's elapsed and −remaining times under the bar (HAK-312); `seek` lets a finger scrub
   * it, sending the position as `arg` on release, while `seek.when` holds.
   */
  | { type:'progress'; value:V3Ref; total:V3Ref; at?:V3Ref; running?:Extract<V3Predicate,{equals:V3Scalar}>; times?:boolean
      seek?:{ action:V3Action; arg:string; when?:V3Predicate[] } }
  | { type:'grid'; columns:V3Track[]; rows:V3Track[]; gap:number; cells:V3Cell[] }
  | { type:'alternatives'; children:V3Node[] }
  /** `name` is an icon name, `$complication.icon` inside a slot style, or a weather condition drawn through the host's map. */
  | { type: 'icon'; name: IconName | V3Ref | (V3Ref & { map: 'weather' }); label?: string; size?: number; filled?: V3Expr; /** While true the glyph turns once every 2.4 s, as v2's fan (HAK-311); still under reduced motion and Low power. */ spin?: V3Expr; transition?: V3Transition; /** Ink level or palette paint, as text's, so an icon can stand in for a word. */ level?: V3TextLevel; paint?: V3TextPaint }
  | { type: 'text'; typography?: V3Typography & { /** Wrap to at most this many lines (8 at most, for a note's body), then end with an ellipsis. */ lines?: number }
    /** A value, or parts joined by a separator, skipping missing and empty ones ("Night Drive — Analog Coast", HAK-312). */
    text: V3Expr | V3TextJoin
    /** `marquee` keeps one line and loops a line too long for its box, as iOS does: pause at the start, scroll past the end and round to the start again; a tile's marquee lines move together. */
    overflow?: 'marquee'; role?: 'label' | 'title' | 'body' | 'caption' | 'name'; level?: V3TextLevel; transition?: V3Transition; paint?: V3TextPaint }
  | { type: 'value'; /** Ink level, as text's: v2 set readings beside a name in the secondary ink. */ level?: V3TextLevel; transition?: V3Transition; paint?: V3TextPaint; typography?: V3Typography; /** Value ramp: Google Sans Flex Light 24, 32 or 40. */ scale?: 's' | 'm' | 'l'; value: V3Expr; unit?: V3Expr; unitStyle?: 'compact'; unitTypography?: V3Typography; fallback?: string; digits?: V3Expr; fallbackDigits?: V3Expr; /** Show a number without its sign, as a change beside an arrow that already says which way (P-HAK-18). */ magnitude?: boolean; words?: { on?:string; off?:string; zero?:string }; /** `elapsed` reads an instant as the time since it, as v2: "12 min", "3 hr", "2 days". `hour` is the bare hour (08), `hourOfDay` the hour on the household's clock (08:00, 8 AM), `weekday` the short day (Sun), as v2's forecasts (HAK-313). `minutes`: whole minutes from now until an instant, rounded down and never below 0, counting down with the host's clock; `words.zero` names 0, such as Arr. */ format?: 'time' | 'day' | 'relativeDay' | 'relativeTime' | 'number' | 'elapsed' | 'hour' | 'hourOfDay' | 'weekday' | 'minutes'; allDay?: V3Expr
    /** 2 puts a figure space before a one-digit number, so columns line up on the last digit (v2's pad). */ pad?: 2 }
  /** A categorical bar: a slot 0–7, or a calendar colour such as `item.color` (HAK-371). `tinted: 'keep'` as `tone`'s (HAK-439). */
  | { type: 'strip'; index: V3Expr; tinted?: 'keep' }
  | ({ type: 'button'; args?: Record<string,V3Scalar>; value?: V3Ref; arg?: string; sendValue?: boolean; plain?: boolean; emphasis?:'accent'|'muted'|'subdued'
    /**
     * A host-drawn filled button, as v2's (HAK-310): `round` a 44-unit circle, `pill` a 30-unit capsule around its icon and
     * label, `wide` a 30-unit capsule that shares the row's free width. `emphasis: 'accent'` lights it (Stop while a cover moves).
     */
    shape?: 'round' | 'pill' | 'wide'
    /** Lays out at its content's size, a glyph, while its 44-unit target reaches past it, as v2's glyph buttons (HAK-312). */
    outset?: boolean } & Omit<Control,'value'|'arg'>)
  /**
   * `aspect` keeps the image at that width-to-height ratio inside its box, as large as the box allows: a number (`1`,
   * `16 / 9`) or a `"16:9"` ratio, between 1:10 and 10:1 (HAK-356). Media's album art is `1`.
   */
  | { type:'image'; source:V3Ref; fallback:V3Node; label?:string; aspect?:V3Aspect }
  | ({ type: 'stepper'; /** v2's surface stepper: the tile's halves are the targets, plain glyphs, a hairline between. */ plain?: boolean; controls?:'leading'|'trailing'; axis?:'horizontal'|'vertical'; domain: { min: number | V3Ref; max: number | V3Ref; step: number | V3Ref } | { choices: V3Ref }; decrement?: V3Node; increment?: V3Node } & Control)
  | ({ type: 'toggle'; plain?:boolean; emphasis?:'accent'|'muted'|'subdued'; /** As a button's. */ outset?: boolean } & Control)
  /**
   * One option from a list of strings (HAK-294): flush segments, the current one lit, as v2's segmented control. The host
   * draws it; a tap sends the option as `arg`. It shows the first `limit` options in list order; the rest wait for the
   * drawer. `show` is fixed or a choice setting of 'label' | 'icon' | 'both'.
   */
  | ({ type: 'choice' } & V3ChoiceOptions & Omit<Control,'style'> & { limit: number; arrangement?: 'row'|'stack'|'balanced'; show?: 'label'|'icon'|'both'|V3Ref
    /**
     * `chips` draws each option as v2's round chip in a row instead (HAK-352): its glyph (its name without one), the
     * current option on the selected disc. The current option always shows, taking the last chip's place past `limit`.
     */
    appearance?: 'segments'|'chips'
    /** The current option is lit only while every condition holds, as v2's mode chips while the unit is on (HAK-376). An option just tapped stays lit. */
    selected?: V3Predicate[] })
  /**
   * `track: 'groove'` draws v2's groove, as the drawer's level (HAK-312); `ends` puts a glyph at each end of it, outside
   * the drag area (Media's volume).
   */
  | ({ type: 'range'; track?:'bar'|'none'|'groove'; ends?:{ low:IconName; high:IconName };
      /** `warmth` paints the whole tile warm to cool across the range (kelvin), with a white edge at the value (v2's Warmth). */
      gradient?: 'warmth';
      /**
       * While it reads false the host draws no level (the edge-lit fill or the bar's fill); the control still drags and
       * shows its style. Usually a toggle setting, as v2's Light "Show level meter" (HAK-354). Default: drawn.
       */
      meter?: V3Expr; limits?:{min?:V3Ref;max?:V3Ref;step?:V3Ref}; min: number; max: number; step: number; axis?: 'horizontal'|'vertical'; drag?: 'absolute'|'relative'; tapStyle?: V3Node;
      /** A button the host places in the control's top-trailing corner, outside the drag surface. */
      chip?: V3Node;
      /** While every condition holds the device is travelling; when they stop holding, an outstanding target clears. */
      travel?: V3Predicate[]; tap?: { action: V3Action; arg: string; value: V3Ref } } & Control)
  /** Month grid from a calendar range input (doc 25). Date cells are host-drawn; `chip` draws each event segment ($item). */
  | { type: 'dateGrid'; source: V3Ref; month?: number | V3Ref; rows?: 'fit' | 'six'; header?: boolean; outside?: 'muted' | 'hidden'; marks?: 'underline' | 'none'; chip?: V3Node; slots?: number }
  /** Consecutive day columns (3 days from today, or the week containing today) with all-day lanes on top and timed items below. */
  | { type: 'dayColumns'; source: V3Ref; days: 3 | 7; header?: boolean; chip?: V3Node; slots?: number; item?: V3Node; empty?: V3Node }
  /**
   * A complication slot on a Full Page layout (doc 29). `style` draws the resolved complication in the face's own type
   * and colour, reading the read-only `$complication` scope. Without a style the host draws icon and text.
   */
  | { type: 'slot'; slot: string; style?: V3Node }
  /** Host-owned, covers only (doc 29): "Back to Home in 0:42" while the cover's time runs out. Nothing on a page. */
  | { type: 'countdown'; typography?: V3Typography }
  /** Host-owned, covers only: a labelled Dismiss the cover places and styles. The host decides what closing means. */
  | { type: 'coverAction'; command: 'dismiss'; label: string; style?: V3Node }
  /**
   * Items side by side in equal columns, as many as fit at `minWidth` up to `limit`, earliest first (HAK-296). For
   * sequences where later items matter less, such as hourly forecasts: columns that don't fit are left off, not summarised.
   * `ahead` keeps only items whose day is after today, as `repeat`'s (a daily forecast's days ahead, doc 36).
   */
  | { type: 'columns'; source: V3Ref; limit: number; minWidth: number; gap?: number; ahead?: boolean; item: V3Node }
  /**
   * The first `limit` items of a list, as v2's Repeat (HAK-313): a column, or a row spread edge to edge with `justify:
   * 'between'`. `ahead` keeps only items whose day is after today (a daily forecast's days ahead). `scale` names an item's
   * low and high fields; the shown items' lowest low and highest high are `$list.low` and `$list.high`, for a span bar.
   * `leading` (such as a rule) sits before the items in the parent stack, and only while there are items; `empty` takes
   * their place while there are none. `fill` takes the parent's room and splits it into equal shares, one per item;
   * `separator` sits between items only; `fit` shows as many whole items as fit the room, up to `limit` (HAK-454).
   */
  | { type: 'repeat'; source: V3Ref; limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; justify?: 'start' | 'end' | 'between'; fill?: boolean
      fit?: boolean; separator?: V3Node; ahead?: boolean; scale?: { low: string; high: string }; item: V3Node; leading?: V3Node; empty?: V3Node
      /**
       * Order the items by a numeric field before the limit (HAK-490): `ascending`, `descending`, or a choice setting
       * whose other values keep the list's order. Items without a number keep their order after the rest.
       */
      sort?: { by: string; order: 'ascending' | 'descending' | V3Ref }
      /** `$list.count` is how many items match these conditions, read in the items and in `leading` (HAK-490). */
      count?: V3Predicate[]
      /** A numeric item field: `$list.total` and `$list.mean` are its sum and average over the items, read as `count` (HAK-490). */
      sum?: string
      /** Vertical lists only: lay the items out in this many equal columns, row by row, 14 apart, such as a two-column legend. */
      columns?: number }
  /** A bar from `from` to `to` on a track running `min` to `max`, as v2's forecast bars (HAK-313). */
  | { type: 'span'; from: V3Ref; to: V3Ref; min: V3Ref; max: V3Ref }
  | { type: 'fitList'; source: V3Ref; limit: number; row: V3Node; groupBy?: V3Ref; heading?: V3Node; empty?: V3Node; where?: V3Ref; end?: V3Ref; sortBy?:V3Ref; leading?:V3Node; emptyDay?:V3Node; remainderBy?:V3Ref; /** `keep`: the "N more" marks keep their paints when tinted, as `tone`'s (HAK-439). */ remainderTinted?:'keep'; remainderNoun?:{one:string; other:string}; /** Rows matching these conditions come first, in their order (HAK-346). */ pin?:V3Predicate[]; /** Only rows matching these conditions (HAK-346). */ filter?:V3Predicate[]; /** `false` leaves out the "N more" line, for a face too small to spare it, such as a 2×1 board. */ remainder?:false;
    /**
     * Only rows whose day (of `sortBy`, else `groupBy`; one under way counts as today) is within this many days from
     * today, 1–31, such as v2's Calendar agenda of the next 1, 3 or 7 days (HAK-354). A ref that reads 0 keeps every day.
     */
    days?: number | V3Ref; /** `scroll` loops rows that don't fit like the marquee instead of fitting them (HAK-347): pinned rows stay, the rest pause at the top, scroll up past the end and round to the top again; no "N more" line and no marquee inside. Reduced motion and Low power fit rows as usual. */ overflow?:'scroll' }
)
/** What a history input asks for. The server negotiates it against the source and the kind's cap (doc 16). */
/**
 * `compare: 'previous'` (HAK-485) also reads the previous period up to the same point, so the summary can state the
 * value against it (`summary.change`, `summary.changePercent`). It costs the provider a second read.
 */
/**
 * `window` may be a `$settings` ref to a choice setting whose options are windows, so the Owner picks the period
 * (P-HAK-18); every option shares the resolution and maxItems.
 */
export type V3HistoryRequest = { window: V3HistoryWindow | V3Ref; resolution: 'raw' | 'minute' | 'hour' | 'day'; maxItems: number; compare?: 'previous' }
/** Elapsed windows end now; local windows run midnight to midnight in the zone: today, the last 7 or 14 days, this month (HAK-488). */
export type V3HistoryWindow = '6h' | '24h' | '7d' | 'localDay' | 'local7d' | 'local14d' | 'localMonth'
/** What a calendar range input asks for: the dates it shows and how many events it can take (doc 25). */
export type V3CalendarRangeRequest = { span: 'upcoming' | 'days3' | 'week' | 'month' | 'twoMonths'; maxItems: number }
/** A tile's outline. `capsule` is declared by the widget, per layout, on a one-row or one-column footprint (1x1 is a circle). */
export type V3Shape = 'standard'|'capsule'
/** Parts of a text joined by `join`; missing and empty parts drop out with their separator. */
export type V3TextJoin = { join: string; parts: V3Expr[] }
export type V3Lit = { when: V3Predicate[]; mixed?: V3Predicate[]; tint?: V3Ref }
/**
 * A tile footprint such as `4x2`, or `page`: the whole display inside its safe area (doc 29). A package can have both.
 * A page layout may be split by `orientation`; one without an orientation serves both. It may also be split by `size`,
 * the display's size class (doc 32): one without a size serves every class it isn't declared for, and a class without
 * its own layout takes the next smaller declared one.
 */
/** An image's width-to-height ratio: a number such as `1` or `16 / 9`, or a `"16:9"` ratio (HAK-356). */
export type V3Aspect = number | `${number}:${number}`

/**
 * What fills the screen behind a Full Page layout (doc 35, HAK-569): the page's wallpaper, the plain theme canvas, or a
 * shader. The host draws it in the page background's place, so there is only ever one background.
 */
export type V3PageBackground = 'page' | 'theme' | V3ShaderBackground
/**
 * One of the page background's Paper shaders (HAK-382). `colors` are up to four hex colours; `{ image }`, the image's
 * sampled colours; or `{ color }` (HAK-461), one colour the value holds, or with `map` the host's colour for it (a
 * weather condition's), ramped into shades. The host tunes them so white text reads, and cross-fades when they change.
 * Without colours, or until an image loads, the key-colour ramp. The content on it draws in the dark theme. Still under
 * reduced motion and Low power.
 */
export type V3ShaderBackground = { type:'shader'; preset:V3ShaderPreset; colors?:string[] | V3ShaderColors; speed?:number }
export type V3ShaderPreset = 'meshGradient' | 'grainGradient' | 'warp' | 'dotOrbit'
/** A shader's colours from one value (HAK-461): an image's sampled colours, or one colour (`map`: the host's for the value). */
export type V3ShaderColors = { image:V3Ref } | { color:V3Ref; map?:'weather' }

export type V3Layout = { footprint: string; orientation?: 'landscape' | 'portrait'; size?: 'compact' | 'regular' | 'expanded'; /** Default `standard`. */ shape?: V3Shape; surface?:'brand'; /** An inset in units, a named one, or v2's compact named control's: shallow block insets and a shorter end (HAK-274). */ padding?:number | V3Inset | { vertical:number; start:number; end:number }; /** Tiles only: fills the whole tile under the content, ignoring the inset. */ backdrop?: V3Node; /** Page layouts only (doc 35): the page's wallpaper (default), the plain theme canvas, or a shader. Pages never draw the tile surface. */ background?: V3PageBackground;
  /**
   * v2's lit tile (HAK-291): while `when` holds the host lights the surface in the key colour, or in the warmth of `tint`
   * (kelvin), with dark lit ink; while `mixed` holds instead (a group partly on) it draws v2's half-lit wash and outline.
   */
  lit?: V3Lit
  /**
   * v2's attention tone (HAK-310): while these hold the host washes the tile amber with an amber rim, and discs turn
   * amber with a dark glyph, for a state worth noticing such as a garage door left open. Text keeps the theme's ink.
   */
  attention?: V3Predicate[]
  /**
   * v2's artwork surface (HAK-312): while `when` holds the host paints the tile from the image, white ink on it. `tint`
   * (default) takes the image's average colour, darkened and clamped as v2's, and a slate until it is known; `image`
   * draws the image over the whole tile under v2's edge scrim, and the plain surface while there is none. With `scrim`
   * the image has no edge scrim, only a shade along the bottom while those conditions hold, for a caption there (HAK-548).
   * On a page that shows the wallpaper the image covers it, and the shade alone draws over the wallpaper.
   * `tap: 'next'` on the photo of a photos setting shows the next one when the tile is tapped, controls aside (HAK-566).
   */
  artwork?: { image: V3Ref; when?: V3Predicate[]; fill?: 'tint' | 'image'; scrim?: V3Predicate[]; tap?: 'next' }
  /** The tile takes the host's colour for a value, as v2's weather tiles take the condition's (HAK-313); a slate without one. */
  tint?: { map: 'weather'; value: V3Ref }
  root: V3Node; ambient?: V3Node; interactive?: V3Node }
/** A complication slot: the shapes it takes, how many lines its text may use, and whether publishing needs it filled. */
export type V3SlotDeclaration = { accepts: ('inline' | 'text')[]; lines?: 1 | 2; required?: boolean }
/** What a package is (doc 29). Required, never inferred. A Full Page widget is a `widget` with a `page` layout. */
export type V3PackageKind = 'widget' | 'complication'
/**
 * An input a widget reads. `optional`: the widget works unbound (a calendar draws its dates without events), so Studio
 * and publish don't ask for a resource. `multiple`: the Owner may bind up to `max` resources, in order, and the host
 * reads them as one combined report (calendar ranges only, HAK-353). A combined input has no controls.
 */
export type V3InputDeclaration = {
  capability: string; optional?: boolean; multiple?: V3MultipleInput; history?: V3HistoryRequest; range?: V3CalendarRangeRequest
  /**
   * A history input's request at particular tile footprints (HAK-488), over `history` at those sizes: the same resource
   * read for today at 4×2 and for the month at 4×4. Keys are fixed layout footprints such as `4x4`.
   */
  historyByFootprint?: Record<string, V3HistoryRequest>
}
/** Up to `max` resources (2–8) bound to one input, combined into one report in the order they are bound. */
/** Several resources in order. `max` limits how many the Owner may pick; without it there is no limit (P-HAK-17). */
export type V3MultipleInput = { max?: number }
export type V3Manifest = {
  formatVersion: 3
  kind: 'widget'
  key: string
  release: string
  title: string
  inputs: Record<string, V3InputDeclaration>
  settings: Record<string, V3Setting>
  layouts: V3Layout[]
  /** Complication slots on the page layouts (doc 29). Slots filter by shape only. */
  slots?: Record<string, V3SlotDeclaration>
  /**
   * Event kinds this Full Page widget presents as a cover (doc 29), and which of its inputs the event's resource fills
   * while the cover shows. The same package still works as a page widget.
   */
  presents?: V3CoverPresentation[]
  palette?: Record<string, { light: string; dark: string; tinted?: 'key' }>
  /** The More drawer, shared by every layout (ADR-039). The widget says what each row is; the host draws it. */
  drawer?: V3Drawer
  /** Made-up sample data the catalog, gallery and CLI draw the widget with, and the host redacts into a skeleton (doc 30). */
  preview?: V3Preview
  /**
   * Presets (HAK-491): ready-made uses of this widget that Studio's Add widget panel lists as entries of their own, such as
   * Batteries for a bar chart. A preset is the same widget with other setting defaults and hints at which resources suit
   * it; any resource with the input's capability can still be bound.
   */
  presets?: V3Preset[]
}
/**
 * What a preset's resources look like, so Studio's resource picker lists matching ones first under Suggested. A resource
 * matches when it meets any hint given: one of the device classes (as the provider names them, such as Home Assistant's
 * `battery`), one of the units its current report carries (`%`, `kWh`), or one of the words in its name.
 */
export type V3PresetSuggestion = {
  /** The input the hints are for; without one, every input. */
  input?: string
  deviceClass?: string[]
  unit?: string[]
  words?: string[]
}
/** A preset (HAK-491). Studio adds the widget with `settings` over its defaults and remembers the preset's key on it. */
export type V3Preset = {
  /** Unique in the package, kept on the placed widget. */
  key: string
  /** Its name in the Add widget panel. */
  title: string
  /** Setting values the widget starts with, over the declared defaults. */
  settings?: Record<string, V3SettingValue>
  suggest?: V3PresetSuggestion
  /** Sample reports and settings for the preset's card, over the widget's preview (the settings above apply too). */
  preview?: V3PreviewSample
}
/** One sample: a report for each input, as its capability reports it, and setting values to show instead of defaults. */
export type V3PreviewSample = {
  reports?: Record<string, Record<string, unknown>>
  settings?: Record<string, V3SettingValue>
}
/**
 * A widget's preview (doc 30). It pins its own moment, a local date and time in `zone` (default 2026-12-12T10:09:30 in
 * UTC), so clocks, calendars and "in 10 min" text draw the same every time. `footprints` gives one size its own sample;
 * its reports and settings replace the shared ones they name. Previews are static, made-up content, never household data.
 */
export type V3Preview = V3PreviewSample & {
  at?: string
  zone?: string
  footprints?: Record<string, V3PreviewSample>
}
export type V3CoverPresentation = { event: string; input: string }
/**
 * Complication shapes (doc 29). `inline` is an icon and text, `text` is short text with an optional label. `value`
 * (bars and rings) is reserved: validation refuses it until a later milestone.
 */
export type V3ComplicationShape = 'inline' | 'text' | 'value'
/**
 * One piece of complication text: a literal, a binding (a string or whole-number field, a setting, `$clock` or `$sun`),
 * or a binding the host formats with the household's locale and 12/24-hour choice.
 */
export type V3TextPart =
  | string
  | V3Ref
  | { format: 'time' | 'weekday' | 'day' | 'month'; value: V3Ref }
  | { format: 'number'; value: V3Ref; digits?: 0 | 1 | 2 }
/** Complication text: parts joined in order. */
export type V3ComplicationText = V3TextPart[]
export type V3ComplicationContent = {
  /** Required for `inline`, refused for `text`. */
  icon?: IconName
  text: V3ComplicationText
  label?: V3ComplicationText
  /** Plain form for screen readers. Required. */
  spoken: V3ComplicationText
  /** Shown when the slot is too small or the complication is unavailable. Literals and `$clock` only. Required. */
  short: V3ComplicationText
}
/** A complication: inputs, settings and grants like a widget, but one shape and its content instead of layouts. */
export type V3ComplicationManifest = {
  formatVersion: 3
  kind: 'complication'
  key: string
  release: string
  title: string
  inputs: Record<string, V3InputDeclaration>
  settings: Record<string, V3Setting>
  shape: V3ComplicationShape
  content: V3ComplicationContent
  /** Optional trusted action, the same contract as a widget button's command. */
  tap?: { action: V3Action; args?: Record<string, V3Scalar> }
}
export type V3Package = V3Manifest | V3ComplicationManifest

/**
 * Where a choice gets its options and their names. A label is the device's (`reported.labels`, a map keyed by option),
 * else `labels`, else the option itself, capitalised; an icon the device's (`reported.icons`), else `icons`.
 */
export type V3ChoiceOptions = {
  options: V3Ref; labels?: Record<string, string>; icons?: Record<string, IconName>; reported?: { labels?: V3Ref; icons?: V3Ref }
  /**
   * What the Owner picked in Studio (HAK-352). `order` reads a list setting: the options it names that `options` holds,
   * in its order; the rest are hidden. While it is null the choice follows `options`. `icons` reads an optionIcons
   * setting, whose icons come before the device's and the author's.
   */
  owner?: { order?: V3Ref; icons?: V3Ref }
  /** Options never shown, such as a climate unit's `off`, which its power switch covers. */
  exclude?: string[]
}
type DrawerControl = { label: string; value: V3Ref; action: V3Action; arg: string; policy?: V3Policy; when?: V3Predicate[] }
/** One option from a list of strings, drawn as a track (up to 5 options) or a select row with a list page. */
export type V3DrawerChoice = DrawerControl & V3ChoiceOptions & { kind: 'choice' }
/** A row of the drawer. Each row follows the rules of the control of the same name. */
export type V3DrawerRow = V3DrawerChoice
  /** Two choices side by side, such as swing up/down and left/right. */
  | { kind: 'pair'; rows: [V3DrawerChoice, V3DrawerChoice]; when?: V3Predicate[] }
  | (DrawerControl & { kind: 'stepper'; domain: { min: number | V3Ref; max: number | V3Ref; step: number | V3Ref }; unit?: string })
  /** A switch carrying its glyph (`power_settings_new` unless `icon` names another). */
  | (DrawerControl & { kind: 'toggle'; icon?: IconName })
  /** A level on a groove: tap or drag where the finger is. `gradient: 'warmth'` paints it warm to cool (kelvin). */
  | (DrawerControl & { kind: 'level'; min: number; max: number; step: number; limits?: { min?: V3Ref; max?: V3Ref; step?: V3Ref }; unit?: string; gradient?: 'warmth' })
  /**
   * A switch for each item of a list, such as a group's members. `itemLabel`, `value` and `args` read the item as `$item`;
   * a tap sends `args` and the opposite of `value` as `arg`. Up to 8 show in place, the rest behind Show all.
   */
  | { kind: 'toggles'; label: string; items: V3Ref; itemLabel: V3Ref; value: V3Ref; action: V3Action; arg: string
    args?: Record<string, V3Ref | V3Scalar>; policy?: V3Policy; when?: V3Predicate[] }
/** The drawer: sections of rows, titled by `title`, else the bound device's name, else the widget's title. */
export type V3Drawer = { title?: V3Expr; sections: { label?: string; when?: V3Predicate[]; rows: V3DrawerRow[] }[] }
export type V3Diagnostic = {
  phase: 'structural' | 'semantic' | 'presentation'
  severity: 'error' | 'warning'
  code: string
  path: string
  footprint?: string
  expected: string
  actual: string
  hint: string
}
