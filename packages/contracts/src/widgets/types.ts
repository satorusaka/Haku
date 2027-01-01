// Capability wire contracts and widget package formats version independently.
import type { V2CapabilityRegistry } from '../v2-capabilities.ts'

import type { IconName } from '../icons.ts'
import type { ExtensionImageName } from '../extension-images.ts'
import type { PhotoSelection } from '../photos.ts'
import type { WidgetScene } from './scene-types.ts'
import type { WidgetChart } from './chart-types.ts'
import type { WidgetFont } from './fonts.ts'
export type { WidgetFont, WidgetFontFamily, WidgetFontWeight, WidgetFontWidth, WidgetNamedRoundness, WidgetNamedWeight, WidgetNamedWidth, WidgetNumerals, WidgetRoundness } from './fonts.ts'
/** How a changed value, icon or text arrives: `auto` (default) uses the host's motion for that role; `none` snaps, for values that change every second. */
export type WidgetTransition = 'auto' | 'none'
/** A curated family, weight, width and numerals (see `fonts.ts`), plus size, case, tracking, leading and trim. */
export type WidgetTypography = WidgetFont & {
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
export type WidgetRegistry = V2CapabilityRegistry
export type WidgetRef = { ref: string }
export type WidgetExpr = string | number | boolean | WidgetRef
export type WidgetAction = { input: string; name: string }
/** A widget's hour cycle setting: the household's, or a 24-hour or 12-hour clock for this widget. */
export type WidgetHourCycleSetting = 'auto' | 'h23' | 'h12'
/** A colour setting's value: the household's key colour or a categorical colour. */
export type WidgetColorSetting = 'key' | 'amber' | 'blue' | 'red' | 'green' | 'purple' | 'teal' | 'pink' | 'grey'
export type WidgetSetting =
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
  | { kind: 'color'; default: WidgetColorSetting; label: string }
  /**
   * The widget's own clock (ADR-040, HAK-354): `auto` follows the household's Time format, `h23` and `h12` override it for
   * this widget's `$clock`, `$sun` and time values. At most one per package.
   */
  | { kind: 'hourCycle'; default: WidgetHourCycleSetting; label: string }
  /**
   * The options the Owner shows, in their order (HAK-352): up to `max` strings, drawn by a choice's `owner.order`. `options`
   * is an input's list of strings, such as a mode list's `modes`, or fixed options, which `offeredBy` (an input's list)
   * narrows to the ones the device offers. A list from an input may default to null: follow the device's options and order.
   */
  | { kind: 'list'; default: string[] | null; label: string; max: number; options: WidgetRef | WidgetSettingOption[]; offeredBy?: WidgetRef; names?: { shown: string; hidden: string } }
  /** An icon the Owner picks for each option of an input's list of strings (HAK-352), drawn by a choice's `owner.icons`. */
  | { kind: 'optionIcons'; default: Record<string, IconName>; label: string; options: WidgetRef }
  /**
   * Photos the Owner chooses from a connection, such as Immich (HAK-548), with the same choices as a Photos background:
   * collections or single photos, how often they change and in which order. The host plays them and gives the widget the
   * one to show as `$photo`. Null until the Owner chooses. At most one per package.
   */
  | { kind: 'photos'; default: null; label: string }
/** A fixed option of a list setting: its value, its name in Studio and, optionally, its glyph there. */
export type WidgetSettingOption = { value: string; label: string; icon?: IconName }
/** A setting's value: a list setting holds strings (or null, following the device), an optionIcons setting a map, a photos setting a selection. */
export type WidgetSettingValue = WidgetScalar | string[] | Record<string, string> | PhotoSelection | null
export type WidgetTrack = { kind: 'fixed'; size: number } | { kind:'intrinsic' } | { kind:'flex'; weight:number }
export type WidgetCell = { row:number; column:number; rowSpan:number; columnSpan:number; child:WidgetNode }
export type WidgetModifier =
  /** Either `all`, or `horizontal` and `vertical` for different insets across and down (HAK-312). */
  | { op:'padding'; all?:number; horizontal?:number; vertical?:number }
  /** A size in units, or `fill`: take all the room the parent offers on that axis, as SwiftUI's `.frame(maxWidth: .infinity)` (HAK-455).
   * `maxWidth` is the most of its stack's width the node may take, such as `50%`; a picture with an `aspect` keeps it. */
  | { op:'frame'; width?:number | 'fill'; height?:number | 'fill'; maxWidth?:`${number}%` }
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
  | { op:'tone'; index:WidgetExpr; tinted?:'keep' }
  /**
   * Draw `content` over this node at a corner, `inset` in from it. `trailingTop` and `trailingBottom` place it just past
   * the trailing edge instead, `inset` away, aligned to the node's top or bottom (with `trim: 'cap'`, the cap top or
   * the baseline), such as AM/PM beside a time. An overlay never takes layout space, so the node doesn't move.
   */
  | { op:'overlay'; content:WidgetNode; anchor:WidgetOverlayAnchor; inset:number }
  /**
   * Draw `content` over the node at the node's own size, or `inset` larger on every side when it is negative. With
   * `each: 'line'` it is drawn once over each line of the node's text, at the size of that line; a scene then reads
   * `$scene.line`, from 0, and `$scene.lines`.
   */
  | { op:'over'; content:WidgetNode; inset:number; each?:'line'; /** Behind the node instead. */ behind?:true }
  /** Reach past the tile inset to the tile edge on these sides (doc 24). The tile still clips to its shape. */
  | { op:'bleed'; sides:WidgetBleedSides }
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
export type WidgetOverlayAnchor = 'topStart'|'topEnd'|'bottomStart'|'bottomEnd'|'trailingTop'|'trailingBottom'
export type WidgetBleedSides = 'all'|'horizontal'|'vertical'|'top'|'bottom'|'leading'|'trailing'
/** Named tile insets in reference px: tight 8, regular 14 (the default), loose 20; capsules add 2. */
export type WidgetInset = 'tight'|'regular'|'loose'
export type WidgetScalar = string | number | boolean
/**
 * A condition on one field: equal (or not), a list includes a value, present or absent, or a number above or below a
 * number or another numeric field, such as a group's `members.on` above 0 and below `members.total` (HAK-291).
 */
export type WidgetFieldPredicate = { field:WidgetRef } & ({ equals:WidgetScalar; not?:boolean } | { includes:WidgetScalar } | { present:boolean } | { above:number|WidgetRef; not?:boolean } | { below:number|WidgetRef; not?:boolean }
  /**
   * The field's value is one of the words in a text, usually a text setting the Owner types, such as favourite bus
   * services "858, 85": words split on commas, semicolons and spaces, compared without case (HAK-346).
   */
  | { among:WidgetRef; not?:boolean }
  /**
   * A time later or earlier than another (HAK-705), usually `$clock.now`. A time is an instant, or a whole day such as
   * 2026-12-26, which starts at midnight where the field comes from. A time that is missing is neither.
   */
  | { after:WidgetRef; not?:boolean } | { before:WidgetRef; not?:boolean }
  /**
   * The field's day is over or among the next `days` days, today being the first (HAK-736), as a list's own `days`: 1 is
   * by today, 2 by tomorrow. A ref that reads 0 takes every day. A time that is missing is by any day.
   */
  | { days:number|WidgetRef; not?:boolean })
/** A condition list holds when all of its conditions do; `any` holds when one of its field conditions does (HAK-291). */
export type WidgetPredicate = WidgetFieldPredicate | { any: WidgetFieldPredicate[] }
export type WidgetCommon = {
  when?: WidgetPredicate[]
  modifiers?: WidgetModifier[]
  priority?: 'required' | 'preferred' | 'optional'
  accent?: boolean
  /** `false` keeps this node as drawn in the host's loading skeleton, such as a brand mark (doc 30). */
  redact?: false
}
export type WidgetPolicy = {
  send: 'continuous' | 'release'
  feedback: 'optimistic' | 'confirmed'
}
type Control = {
  value: WidgetRef
  action: WidgetAction
  arg: string
  label: string
  style?: WidgetNode
  policy?: WidgetPolicy
}
export type WidgetStack = {
  arrange?: {
    align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
    justify?: 'start' | 'center' | 'end' | 'between'
    gap?: number
    fill?: boolean
  }
}
/** Text emphasis: primary ink, secondary (label grey) or tertiary (quieter than secondary). Derived from the theme, including tinted paints. */
export type WidgetTextLevel = 'primary' | 'secondary' | 'tertiary'
/**
 * Paint text in a colour instead of its level's ink: `accent` is the key colour at full strength (the `accent` flag
 * mixes it towards the ink for small labels), `accentSecondary` the key in a secondary tone (the key mixed with the
 * secondary ink, such as a month beside its weekday), any other name is one of the package's palette colours. In tinted mode a
 * palette colour marked `tinted: 'key'` follows the key.
 */
export type WidgetTextPaint = string
export type WidgetNode = WidgetCommon & (
  | WidgetScene
  | WidgetChart
  | ({ type: 'row' | 'column'; children: WidgetNode[]; align?:'baseline' } & WidgetStack)
  /** The More button: opens the widget's host-drawn drawer (ADR-039). The host draws the glyph and names it. */
  | { type:'more'; /** As a button's: the glyph's own 24-unit box, its 44 px target reaching past it (HAK-312). */ outset?: boolean }
  /**
   * A round chip behind its content. `lit` true draws it lit, as v2's icon switch chip (HAK-291). `ring` draws v2's
   * progress ring just outside the chip (HAK-310): a 0–100 number fills it, null turns a quarter arc (no position).
   */
  | { type:'disc'; content:WidgetNode; lit?:WidgetExpr; ring?:WidgetRef }
  | { type:'rule'; axis:'horizontal'|'vertical' }
  /**
   * A track position. `times` draws v2's elapsed and −remaining times under the bar (HAK-312); `seek` lets a finger scrub
   * it, sending the position as `arg` on release, while `seek.when` holds.
   */
  | { type:'progress'; value:WidgetRef; total:WidgetRef; at?:WidgetRef; running?:Extract<WidgetPredicate,{equals:WidgetScalar}>; times?:boolean
      seek?:{ action:WidgetAction; arg:string; when?:WidgetPredicate[] } }
  | { type:'grid'; columns:WidgetTrack[]; rows:WidgetTrack[]; gap:number; cells:WidgetCell[] }
  | { type:'alternatives'; children:WidgetNode[] }
  /** `name` is an icon name, `$complication.icon` inside a slot style, or a weather condition drawn through the host's map. */
  | { type: 'icon'; name: IconName | WidgetRef | (WidgetRef & { map: 'weather' }); label?: string; size?: number; filled?: WidgetExpr; /** While true the glyph turns once every 2.4 s, as v2's fan (HAK-311); still under reduced motion and Low power. */ spin?: WidgetExpr; transition?: WidgetTransition; /** Ink level or palette paint, as text's, so an icon can stand in for a word. */ level?: WidgetTextLevel; paint?: WidgetTextPaint }
  | { type: 'text'; typography?: WidgetTypography & { /** Wrap to at most this many lines (8 at most, for a note's body), then end with an ellipsis. */ lines?: number }
    /** A value, or parts joined by a separator, skipping missing and empty ones ("Night Drive — Analog Coast", HAK-312). */
    text: WidgetExpr | WidgetTextJoin
    /** `marquee` keeps one line and loops a line too long for its box, as iOS does: pause at the start, scroll past the end and round to the start again; a tile's marquee lines move together. */
    overflow?: 'marquee'; role?: 'label' | 'title' | 'body' | 'caption' | 'name'; level?: WidgetTextLevel; transition?: WidgetTransition; paint?: WidgetTextPaint }
  | { type: 'value'; /** Ink level, as text's: v2 set readings beside a name in the secondary ink. */ level?: WidgetTextLevel; transition?: WidgetTransition; paint?: WidgetTextPaint; typography?: WidgetTypography; /** Value ramp: Google Sans Flex Light 24, 32 or 40. */ scale?: 's' | 'm' | 'l'; value: WidgetExpr; unit?: WidgetExpr; unitStyle?: 'compact'; unitTypography?: WidgetTypography; fallback?: string; digits?: WidgetExpr; fallbackDigits?: WidgetExpr; /** Show a number without its sign, as a change beside an arrow that already says which way (P-HAK-18). */ magnitude?: boolean; words?: { on?:string; off?:string; zero?:string }; /** `hour` is the bare hour (08), `hourOfDay` the hour on the household's clock (08:00, 8 AM), `weekday` the short day (Sun), as v2's forecasts (HAK-313). `duration` is a length of time: see `direction` and `style`. */ format?: 'time' | 'day' | 'relativeDay' | 'relativeTime' | 'number' | 'hour' | 'hourOfDay' | 'weekday' | 'duration'; allDay?: WidgetExpr
    /**
     * What a `duration` measures (HAK-707): from now `until` an instant, or `since` it, moving with the host's clock and
     * never below 0. Without it the value is itself a length, in seconds.
     */
    direction?: 'until' | 'since'
    /** How a `duration` reads: `words`, the default, "2 hrs 21 mins", and days from 24 hours on; `largest`, only its largest unit, "2 hrs"; `minutes`, whole minutes as a number, whose `words.zero` names 0, such as Arr. */
    style?: 'words' | 'largest' | 'minutes'
    /** 2 puts a figure space before a one-digit number, so columns line up on the last digit (v2's pad). */ pad?: 2 }
  /** A categorical bar: a slot 0–7, or a calendar colour such as `item.color` (HAK-371). `tinted: 'keep'` as `tone`'s (HAK-439). */
  | { type: 'strip'; index: WidgetExpr; tinted?: 'keep' }
  | ({ type: 'button'; /** The command's arguments. In a list's row one may read the row, such as `$item.id` (HAK-616). */ args?: Record<string,WidgetScalar | WidgetRef>; value?: WidgetRef; arg?: string; sendValue?: boolean; plain?: boolean; emphasis?:'accent'|'muted'|'subdued'
    /**
     * A host-drawn filled button (HAK-310, HAK-602): `round` a 44-unit circle, `pill` a 30-unit capsule around its icon and
     * label, `wide` a 30-unit capsule that shares the row's free width. The fields below style a shaped button only.
     */
    shape?: 'round' | 'pill' | 'wide'
    /** `accent` is lit in the key colour (or `color`), `regular` (the default) grey, `quiet` has no background, `danger` is red. */
    look?: 'accent' | 'regular' | 'quiet' | 'danger'
    /** `small`, for list rows: a 30-unit circle or a 26-unit capsule. The target stays 44 px. */
    size?: 'small'
    /** The palette colour an `accent` button is lit in, instead of the key colour. */
    color?: string
    /** Acts on a second tap within 4 s. `true` says "Tap again to" and the label; a string says that instead. */
    confirm?: true | string
    /** While every condition holds the button shows it is working and takes no taps, such as an update under way. */
    busy?: WidgetPredicate[]
    /** While every condition holds the button is dimmed and takes no taps, such as Next on the last page. */
    disabled?: WidgetPredicate[]
    /** Lays out at its content's size, a glyph, while its 44-unit target reaches past it, as v2's glyph buttons (HAK-312). */
    outset?: boolean } & Omit<Control,'value'|'arg'>)
  /**
   * `aspect` keeps the image at that width-to-height ratio inside its box, as large as the box allows: a number (`1`,
   * `16 / 9`) or a `"16:9"` ratio, between 1:10 and 10:1 (HAK-356). Media's album art is `1`. `source` is a report's
   * picture field, or one of the extension's own images by name, `'<extension id>:<image>'` (HAK-840).
   */
  | { type:'image'; source:WidgetRef | ExtensionImageName; fallback:WidgetNode; label?:string; aspect?:WidgetAspect }
  | ({ type: 'stepper'; /** v2's surface stepper: the tile's halves are the targets, plain glyphs, a hairline between. */ plain?: boolean; controls?:'leading'|'trailing'; axis?:'horizontal'|'vertical'; domain: { min: number | WidgetRef; max: number | WidgetRef; step: number | WidgetRef } | { choices: WidgetRef }; decrement?: WidgetNode; increment?: WidgetNode } & Control)
  | ({ type: 'toggle'; /** Other arguments of the command, as a button's, such as which row of a list. */ args?: Record<string,WidgetScalar | WidgetRef>; plain?:boolean; emphasis?:'accent'|'muted'|'subdued'; /** As a button's. */ outset?: boolean } & Control)
  /**
   * One option from a list of strings (HAK-294): flush segments, the current one lit, as v2's segmented control. The host
   * draws it; a tap sends the option as `arg`. It shows the first `limit` options in list order; the rest wait for the
   * drawer. `show` is fixed or a choice setting of 'label' | 'icon' | 'both'.
   */
  | ({ type: 'choice' } & WidgetChoiceOptions & Omit<Control,'style'> & { limit: number; arrangement?: 'row'|'stack'|'balanced'; show?: 'label'|'icon'|'both'|WidgetRef
    /**
     * `chips` draws each option as v2's round chip in a row instead (HAK-352): its glyph (its name without one), the
     * current option on the selected disc. The current option always shows, taking the last chip's place past `limit`.
     */
    appearance?: 'segments'|'chips'
    /** The current option is lit only while every condition holds, as v2's mode chips while the unit is on (HAK-376). An option just tapped stays lit. */
    selected?: WidgetPredicate[] })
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
      meter?: WidgetExpr; limits?:{min?:WidgetRef;max?:WidgetRef;step?:WidgetRef}; min: number; max: number; step: number; axis?: 'horizontal'|'vertical'; drag?: 'absolute'|'relative'; tapStyle?: WidgetNode;
      /** A button the host places in the control's top-trailing corner, outside the drag surface. */
      chip?: WidgetNode;
      /** While every condition holds the device is travelling; when they stop holding, an outstanding target clears. */
      travel?: WidgetPredicate[]; tap?: { action: WidgetAction; arg: string; value: WidgetRef } } & Control)
  /** Month grid from a calendar range input (doc 25). Date cells are host-drawn; `chip` draws each event segment ($item). */
  | { type: 'dateGrid'; source: WidgetRef; month?: number | WidgetRef; rows?: 'fit' | 'six'; header?: boolean; outside?: 'muted' | 'hidden'; marks?: 'underline' | 'none'; chip?: WidgetNode; slots?: number }
  /** Consecutive day columns (3 days from today, or the week containing today) with all-day lanes on top and timed items below. */
  | { type: 'dayColumns'; source: WidgetRef; days: 3 | 7; header?: boolean; chip?: WidgetNode; slots?: number; item?: WidgetNode; empty?: WidgetNode }
  /**
   * Any list whose items have a start and an end, against the hours (HAK-708). The host places each item by its time and
   * length, side by side where they overlap, and draws a line at every mark and at now. `item` draws one ($item), and
   * `brief` one whose block is lower than `tall`; no block is lower than `least`. `mark` draws the label of a mark, whose
   * time is `$list.time`, and `now` the one beside the line for now. `hours` makes it today, and is the least it covers:
   * an earlier or later item that isn't over widens it. `around` is instead so many minutes before and after now. The
   * marks are `every` so many minutes, 60 when left out.
   */
  | { type: 'timeline'; source: WidgetRef; start: WidgetRef; end: WidgetRef; filter?: WidgetPredicate[]; item: WidgetNode; brief?: WidgetNode; tall?: number; least?: number
      hours?: [number, number]; around?: { before: number; after: number }; every?: number; mark?: WidgetNode; now?: WidgetNode }
  /**
   * A complication slot on a Full Page layout (doc 29). `style` draws the resolved complication in the face's own type
   * and colour, reading the read-only `$complication` scope. Without a style the host draws icon and text.
   */
  | { type: 'slot'; slot: string; style?: WidgetNode }
  /** Host-owned, covers only (doc 29): "Back to Home in 0:42" while the cover's time runs out. Nothing on a page. */
  | { type: 'countdown'; typography?: WidgetTypography }
  /** Host-owned, covers only: a labelled Dismiss the cover places and styles. The host decides what closing means. */
  | { type: 'coverAction'; command: 'dismiss'; label: string; style?: WidgetNode }
  /**
   * Items side by side in equal columns, as many as fit at `minWidth` up to `limit`, earliest first (HAK-296). For
   * sequences where later items matter less, such as hourly forecasts: columns that don't fit are left off, not summarised.
   * `ahead` keeps only items whose day is after today, as `repeat`'s (a daily forecast's days ahead, doc 36).
   */
  | { type: 'columns'; source: WidgetRef; limit: number; minWidth: number; gap?: number; ahead?: boolean; item: WidgetNode }
  /**
   * The first `limit` items of a list, as v2's Repeat (HAK-313): a column, or a row spread edge to edge with `justify:
   * 'between'`. `ahead` keeps only items whose day is after today (a daily forecast's days ahead). `scale` names an item's
   * low and high fields; the shown items' lowest low and highest high are `$list.low` and `$list.high`, for a span bar.
   * `leading` (such as a rule) sits before the items in the parent stack, and only while there are items; `empty` takes
   * their place while there are none. `fill` takes the parent's room and splits it into equal shares, one per item;
   * `separator` sits between items only; `fit` shows as many whole items as fit the room, up to `limit` (HAK-454).
   */
  | { type: 'repeat'; source: WidgetRef; limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; justify?: 'start' | 'end' | 'between'; fill?: boolean
      fit?: boolean; separator?: WidgetNode; ahead?: boolean; scale?: { low: string; high: string }; item: WidgetNode; leading?: WidgetNode; empty?: WidgetNode
      /**
       * Order the items by a numeric field before the limit (HAK-490): `ascending`, `descending`, or a choice setting
       * whose other values keep the list's order. Items without a number keep their order after the rest.
       */
      sort?: { by: string; order: 'ascending' | 'descending' | WidgetRef }
      /** Only items matching these conditions (HAK-708). */
      filter?: WidgetPredicate[]
      /** Drawn after the items when there are more than `limit` (HAK-708). It reads what a `fitList`'s does. */
      remainder?: WidgetNode
      /** Only the first item for each value of this field (HAK-706), before the limit, such as one mark for each colour. */
      distinct?: string
      /** `$list.count` is how many items match these conditions, read in the items and in `leading` (HAK-490). */
      count?: WidgetPredicate[]
      /** A numeric item field: `$list.total` and `$list.mean` are its sum and average over the items, read as `count` (HAK-490). */
      sum?: string
      /** Vertical lists only: lay the items out in this many equal columns, row by row, 14 apart, such as a two-column legend. */
      columns?: number }
  /** A bar from `from` to `to` on a track running `min` to `max`, as v2's forecast bars (HAK-313). */
  | { type: 'span'; from: WidgetRef; to: WidgetRef; min: WidgetRef; max: WidgetRef }
  /**
   * Where the layout's paged list draws its arrows and count, such as in a header, in place of the line under its rows
   * (HAK-616). It takes no room while every row fits on one page.
   */
  | { type: 'pager'; /** Leave out the "1–4 of 6" beside the arrows. */ count?: false }
  | { type: 'fitList'; source: WidgetRef; limit: number; row: WidgetNode;
    /** The field that tells rows apart, such as `$item.id`: a row with buttons needs one, so their state follows the row (HAK-616). */
    key?: WidgetRef; groupBy?: WidgetRef; heading?: WidgetNode; empty?: WidgetNode; where?: WidgetRef; end?: WidgetRef; sortBy?:WidgetRef; leading?:WidgetNode; emptyDay?:WidgetNode; /** The first row matching these conditions, and any at the same time, reads `$list.marked` as true (HAK-705). */ mark?:WidgetPredicate[]; /** Rows matching these conditions come first, in their order (HAK-346). */ pin?:WidgetPredicate[]; /** Only rows matching these conditions (HAK-346). */ filter?:WidgetPredicate[]; 
    /**
     * Draws the line for the rows that don't fit (HAK-706), in place of the host's "2 more". It reads `$list.text` (the
     * host's words), `$list.remaining` (how many, null when the list isn't whole) and `$list.rest` (those rows). `false`
     * leaves the line out, for a face too small to spare it, such as a 2×1 board.
     */
    remainder?:WidgetNode|false;
    /**
     * Only rows whose day (of `sortBy`, else `groupBy`; one under way counts as today) is within this many days from
     * today, 1–31, such as v2's Calendar agenda of the next 1, 3 or 7 days (HAK-354). A ref that reads 0 keeps every day.
     */
    days?: number | WidgetRef; /** `scroll` loops rows that don't fit like the marquee instead of fitting them (HAK-347): pinned rows stay, the rest pause at the top, scroll up past the end and round to the top again; no "N more" line and no marquee inside. Reduced motion and Low power fit rows as usual. `page` shows whole rows a page at a time, with arrows when they don't all fit (HAK-616). */ overflow?:'scroll' | 'page'
    /** A row that stops matching `filter` stays this many seconds, so a wrong tap can be taken back, then leaves. Needs `key`. */
    linger?: number
    /** Rows one after the other, on to a new line when they don't fit, such as chips, `gap` apart. */
    flow?: 'wrap'; gap?: number }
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
export type WidgetHistoryRequest = { window: WidgetHistoryWindow | WidgetRef; resolution: 'raw' | 'minute' | 'hour' | 'day'; maxItems: number; compare?: 'previous' }
/** Elapsed windows end now; local windows run midnight to midnight in the zone: today, the last 7 or 14 days, this month (HAK-488). */
export type WidgetHistoryWindow = '6h' | '24h' | '7d' | 'localDay' | 'local7d' | 'local14d' | 'localMonth'
/** What a calendar range input asks for: the dates it shows and how many events it can take (doc 25). */
export type WidgetCalendarRangeRequest = { span: 'upcoming' | 'days3' | 'week' | 'month' | 'twoMonths'; maxItems: number }
/** A tile's outline. `capsule` is declared by the widget, per layout, on a one-row or one-column footprint (1x1 is a circle). */
export type WidgetShape = 'standard'|'capsule'
/** Parts of a text joined by `join`; missing and empty parts drop out with their separator. */
export type WidgetTextJoin = { join: string; parts: WidgetExpr[] }
export type WidgetLit = { when: WidgetPredicate[]; mixed?: WidgetPredicate[]; tint?: WidgetRef }
/**
 * A tile footprint such as `4x2`, or `page`: the whole display inside its safe area (doc 29). A package can have both.
 * A page layout may be split by `orientation`; one without an orientation serves both. It may also be split by `size`,
 * the display's size class (doc 32): one without a size serves every class it isn't declared for, and a class without
 * its own layout takes the next smaller declared one.
 */
/** An image's width-to-height ratio: a number such as `1` or `16 / 9`, or a `"16:9"` ratio (HAK-356). */
export type WidgetAspect = number | `${number}:${number}`

/**
 * What fills the screen behind a Full Page layout (doc 35, HAK-569): the page's wallpaper, the plain theme canvas, or a
 * shader. The host draws it in the page background's place, so there is only ever one background.
 */
export type WidgetPageBackground = 'page' | 'theme' | WidgetShaderBackground
/**
 * One of the page background's Paper shaders (HAK-382). `colors` are up to four hex colours; `{ image }`, the image's
 * sampled colours; or `{ color }` (HAK-461), one colour the value holds, or with `map` the host's colour for it (a
 * weather condition's), ramped into shades. The host tunes them so white text reads, and cross-fades when they change.
 * Without colours, or until an image loads, the key-colour ramp. The content on it draws in the dark theme. Still under
 * reduced motion and Low power.
 */
export type WidgetShaderBackground = { type:'shader'; preset:WidgetShaderPreset; colors?:string[] | WidgetShaderColors; speed?:number }
export type WidgetShaderPreset = 'meshGradient' | 'grainGradient' | 'warp' | 'dotOrbit'
/** A shader's colours from one value (HAK-461): an image's sampled colours, or one colour (`map`: the host's for the value). */
export type WidgetShaderColors = { image:WidgetRef } | { color:WidgetRef; map?:'weather' }

export type WidgetLayout = { footprint: string; orientation?: 'landscape' | 'portrait'; size?: 'compact' | 'regular' | 'expanded'; /** Default `standard`. */ shape?: WidgetShape; surface?:'brand'; /** An inset in units, a named one, or v2's compact named control's: shallow block insets and a shorter end (HAK-274). */ padding?:number | WidgetInset | { vertical:number; start:number; end:number }; /** Tiles only: fills the whole tile under the content, ignoring the inset. */ backdrop?: WidgetNode; /** Page layouts only (doc 35): the page's wallpaper (default), the plain theme canvas, or a shader. Pages never draw the tile surface. */ background?: WidgetPageBackground;
  /**
   * v2's lit tile (HAK-291): while `when` holds the host lights the surface in the key colour, or in the warmth of `tint`
   * (kelvin), with dark lit ink; while `mixed` holds instead (a group partly on) it draws v2's half-lit wash and outline.
   */
  lit?: WidgetLit
  /**
   * v2's attention tone (HAK-310): while these hold the host washes the tile amber with an amber rim, and discs turn
   * amber with a dark glyph, for a state worth noticing such as a garage door left open. Text keeps the theme's ink.
   */
  attention?: WidgetPredicate[]
  /**
   * v2's artwork surface (HAK-312): while `when` holds the host paints the tile from the image, white ink on it. `tint`
   * (default) takes the image's average colour, darkened and clamped as v2's, and a slate until it is known; `image`
   * draws the image over the whole tile under v2's edge scrim, and the plain surface while there is none. With `scrim`
   * the image has no edge scrim, only a shade along the bottom while those conditions hold, for a caption there (HAK-548).
   * On a page that shows the wallpaper the image covers it, and the shade alone draws over the wallpaper.
   * `tap: 'next'` on the photo of a photos setting shows the next one when the tile is tapped, controls aside (HAK-566).
   */
  artwork?: { image: WidgetRef; when?: WidgetPredicate[]; fill?: 'tint' | 'image'; scrim?: WidgetPredicate[]; tap?: 'next' }
  /** The tile takes the host's colour for a value, as v2's weather tiles take the condition's (HAK-313); a slate without one. */
  tint?: { map: 'weather'; value: WidgetRef }
  root: WidgetNode; ambient?: WidgetNode; interactive?: WidgetNode }
/** A complication slot: the shapes it takes, how many lines its text may use, and whether publishing needs it filled. */
export type WidgetSlotDeclaration = { accepts: ('inline' | 'text')[]; lines?: 1 | 2; required?: boolean }
/** What a package is (doc 29). Required, never inferred. A Full Page widget is a `widget` with a `page` layout. */
export type WidgetPackageKind = 'widget' | 'complication'
/**
 * An input a widget reads. `optional`: the widget works unbound (a calendar draws its dates without events), so Studio
 * and publish don't ask for a resource. `multiple`: the Owner may bind up to `max` resources, in order, and the host
 * reads them as one combined report (calendar ranges only, HAK-353). A combined input has no controls.
 */
export type WidgetInputDeclaration = {
  capability: string; optional?: boolean; multiple?: WidgetMultipleInput; history?: WidgetHistoryRequest; range?: WidgetCalendarRangeRequest
  /**
   * A history input's request at particular tile footprints (HAK-488), over `history` at those sizes: the same resource
   * read for today at 4×2 and for the month at 4×4. Keys are fixed layout footprints such as `4x4`.
   */
  historyByFootprint?: Record<string, WidgetHistoryRequest>
  /**
   * The widget's own settings its extension needs to make this input's report, such as a filter over a long list
   * (HAK-723). The extension's module then answers for this widget, in the same capability. Controls still act on the
   * bound resource.
   */
  settings?: string[]
}
/** Up to `max` resources (2–8) bound to one input, combined into one report in the order they are bound. */
/** Several resources in order. `max` limits how many the Owner may pick; without it there is no limit (P-HAK-17). */
export type WidgetMultipleInput = { max?: number; combine?: WidgetCombine }
/**
 * How a list input's resources read as one (HAK-672), by report field, under `<input>.all`. `sum` adds numbers up, `max`
 * takes the highest number or latest text, `first` the first resource's own. `{ by }` joins a list, in order of these
 * fields of its items; each item also has its resource's `entry`.
 */
export type WidgetCombine = Record<string, 'sum' | 'max' | 'first' | { by: string[]; descending?: true }>
export type WidgetManifest = {
  formatVersion: 1
  kind: 'widget'
  key: string
  release: string
  title: string
  inputs: Record<string, WidgetInputDeclaration>
  settings: Record<string, WidgetSetting>
  layouts: WidgetLayout[]
  /** Complication slots on the page layouts (doc 29). Slots filter by shape only. */
  slots?: Record<string, WidgetSlotDeclaration>
  /**
   * Event kinds this Full Page widget presents as a cover (doc 29), and which of its inputs the event's resource fills
   * while the cover shows. The same package still works as a page widget.
   */
  presents?: WidgetCoverPresentation[]
  palette?: Record<string, { light: string; dark: string; tinted?: 'key' }>
  /** The More drawer, shared by every layout (ADR-039). The widget says what each row is; the host draws it. */
  drawer?: WidgetDrawer
  /** Made-up sample data the catalog, gallery and CLI draw the widget with, and the host redacts into a skeleton (doc 30). */
  preview?: WidgetPreviewDeclaration
  /**
   * Presets (HAK-491): ready-made uses of this widget that Studio's Add widget panel lists as entries of their own, such as
   * Batteries for a bar chart. A preset is the same widget with other setting defaults and hints at which resources suit
   * it; any resource with the input's capability can still be bound.
   */
  presets?: WidgetPreset[]
}
/**
 * What a preset's resources look like, so Studio's resource picker lists matching ones first under Suggested. A resource
 * matches when it meets any hint given: one of the device classes (as the provider names them, such as Home Assistant's
 * `battery`), one of the units its current report carries (`%`, `kWh`), or one of the words in its name.
 */
export type WidgetPresetSuggestion = {
  /** The input the hints are for; without one, every input. */
  input?: string
  deviceClass?: string[]
  unit?: string[]
  words?: string[]
}
/** A preset (HAK-491). Studio adds the widget with `settings` over its defaults and remembers the preset's key on it. */
export type WidgetPreset = {
  /** Unique in the package, kept on the placed widget. */
  key: string
  /** Its name in the Add widget panel. */
  title: string
  /** Setting values the widget starts with, over the declared defaults. */
  settings?: Record<string, WidgetSettingValue>
  suggest?: WidgetPresetSuggestion
  /** Sample reports and settings for the preset's card, over the widget's preview (the settings above apply too). */
  preview?: WidgetPreviewSample
}
/** One sample: a report for each input, as its capability reports it, and setting values to show instead of defaults. */
export type WidgetPreviewSample = {
  reports?: Record<string, Record<string, unknown>>
  settings?: Record<string, WidgetSettingValue>
}
/**
 * A widget's preview (doc 30). It pins its own moment, a local date and time in `zone` (default 2026-12-12T10:09:30 in
 * UTC), so clocks, calendars and "in 10 min" text draw the same every time. `footprints` gives one size its own sample;
 * its reports and settings replace the shared ones they name. Previews are static, made-up content, never household data.
 */
export type WidgetPreviewDeclaration = WidgetPreviewSample & {
  at?: string
  zone?: string
  footprints?: Record<string, WidgetPreviewSample>
}
export type WidgetCoverPresentation = { event: string; input: string }
/**
 * Complication shapes (doc 29). `inline` is an icon and text, `text` is short text with an optional label. `value`
 * (bars and rings) is reserved: validation refuses it until a later milestone.
 */
export type ComplicationShape = 'inline' | 'text' | 'value'
/**
 * One piece of complication text: a literal, a binding (a string or whole-number field, a setting, `$clock`, `$sun` or
 * `$pick`), a binding the host formats with the household's locale and 12/24-hour choice, or parts that depend on
 * conditions (HAK-792). A bound text too long for its place ends in an ellipsis; everything around it stays.
 */
export type WidgetTextPart =
  | string
  | WidgetRef
  /** `zone` is an IANA time zone or a ref to one, for the time elsewhere; without it the report's own or the household's. */
  | { format: 'time' | 'weekday' | 'day' | 'month'; value: WidgetRef; zone?: string | WidgetRef }
  /** `digits` may read the sensor's own, at most 2; a missing one shows up to one decimal. */
  | { format: 'number'; value: WidgetRef; digits?: 0 | 1 | 2 | WidgetRef }
  /** The time left until an instant: "1 hr 5 mins", or with `largest` only "1 hr". `zero` replaces the last minute. */
  | { format: 'until'; value: WidgetRef; style?: 'words' | 'largest'; zero?: string }
  /** The name of the option a choice setting has. */
  | { format: 'option'; value: WidgetRef }
  /** `then` while the conditions hold, `else` (or nothing) otherwise. */
  | { when: WidgetPredicate[]; then: WidgetTextPart[]; else?: WidgetTextPart[] }
/** Complication text: parts joined in order. */
export type ComplicationText = WidgetTextPart[]
/**
 * A complication's icon (HAK-792): a name, an icon setting or a report's icon name, the glyph of a weather condition, or
 * one that depends on conditions. A binding that names no icon draws none.
 */
export type ComplicationIcon = IconName | (WidgetRef & { map?: 'weather' })
  | { when: WidgetPredicate[]; then: ComplicationIcon; else?: ComplicationIcon }
/**
 * The first item of a list that meets the conditions (HAK-792), which read it as `$item`: the next event, the first
 * server that is down. Read as `$pick.<name>.item.<field>`; `$pick.<name>.count` is how many meet them.
 */
export type ComplicationPick = { from: WidgetRef; where?: WidgetPredicate[] }
export type ComplicationContent = {
  /** Required for `inline`, refused for `text`. */
  icon?: ComplicationIcon
  text: ComplicationText
  label?: ComplicationText
  /** Plain form for screen readers. Required. */
  spoken: ComplicationText
  /** Shown when the slot is too small or the complication is unavailable. Literals, `$clock` and settings only. Required. */
  short: ComplicationText
}
/** A complication: inputs, settings and grants like a widget, but one shape and its content instead of layouts. */
export type ComplicationManifest = {
  formatVersion: 1
  kind: 'complication'
  key: string
  release: string
  title: string
  inputs: Record<string, WidgetInputDeclaration>
  settings: Record<string, WidgetSetting>
  shape: ComplicationShape
  /** Items found in lists, by name. */
  picks?: Record<string, ComplicationPick>
  content: ComplicationContent
  /** Optional trusted action, the same contract as a widget button's command. */
  tap?: { action: WidgetAction; args?: Record<string, WidgetScalar> }
  /** Made-up sample data Studio and the CLI draw it with, as a widget's. */
  preview?: Omit<WidgetPreviewDeclaration, 'footprints'>
}
export type WidgetPackage = WidgetManifest | ComplicationManifest

/**
 * Where a choice gets its options and their names. A label is the device's (`reported.labels`, a map keyed by option),
 * else `labels`, else the option itself, capitalised; an icon the device's (`reported.icons`), else `icons`.
 */
export type WidgetChoiceOptions = {
  options: WidgetRef; labels?: Record<string, string>; icons?: Record<string, IconName>; reported?: { labels?: WidgetRef; icons?: WidgetRef }
  /**
   * What the Owner picked in Studio (HAK-352). `order` reads a list setting: the options it names that `options` holds,
   * in its order; the rest are hidden. While it is null the choice follows `options`. `icons` reads an optionIcons
   * setting, whose icons come before the device's and the author's.
   */
  owner?: { order?: WidgetRef; icons?: WidgetRef }
  /** Options never shown, such as a climate unit's `off`, which its power switch covers. */
  exclude?: string[]
}
type DrawerControl = { label: string; value: WidgetRef; action: WidgetAction; arg: string; policy?: WidgetPolicy; when?: WidgetPredicate[] }
/** One option from a list of strings, drawn as a track (up to 5 options) or a select row with a list page. */
export type WidgetDrawerChoice = DrawerControl & WidgetChoiceOptions & { kind: 'choice' }
/** A row of the drawer. Each row follows the rules of the control of the same name. */
export type WidgetDrawerRow = WidgetDrawerChoice
  /** Two choices side by side, such as swing up/down and left/right. */
  | { kind: 'pair'; rows: [WidgetDrawerChoice, WidgetDrawerChoice]; when?: WidgetPredicate[] }
  | (DrawerControl & { kind: 'stepper'; domain: { min: number | WidgetRef; max: number | WidgetRef; step: number | WidgetRef }; unit?: string })
  /** A switch carrying its glyph (`power_settings_new` unless `icon` names another). */
  | (DrawerControl & { kind: 'toggle'; icon?: IconName })
  /** A level on a groove: tap or drag where the finger is. `gradient: 'warmth'` paints it warm to cool (kelvin). */
  | (DrawerControl & { kind: 'level'; min: number; max: number; step: number; limits?: { min?: WidgetRef; max?: WidgetRef; step?: WidgetRef }; unit?: string; gradient?: 'warmth' })
  /**
   * A switch for each item of a list, such as a group's members. `itemLabel`, `value` and `args` read the item as `$item`;
   * a tap sends `args` and the opposite of `value` as `arg`. Up to 8 show in place, the rest behind Show all.
   */
  | { kind: 'toggles'; label: string; items: WidgetRef; itemLabel: WidgetRef; value: WidgetRef; action: WidgetAction; arg: string
    args?: Record<string, WidgetRef | WidgetScalar>; policy?: WidgetPolicy; when?: WidgetPredicate[] }
/** The drawer: sections of rows, titled by `title`, else the bound device's name, else the widget's title. */
export type WidgetDrawer = { title?: WidgetExpr; sections: { label?: string; when?: WidgetPredicate[]; rows: WidgetDrawerRow[] }[] }
export type WidgetDiagnostic = {
  phase: 'structural' | 'semantic' | 'presentation'
  severity: 'error' | 'warning'
  code: string
  path: string
  footprint?: string
  expected: string
  actual: string
  hint: string
}
