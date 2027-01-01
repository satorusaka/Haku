import { background, calendarInput, choiceSetting, clip, fitList, input, level, modify, optional, padding, paint, setting, stack, strip, text, textSetting, tone, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { moreLine } from './more-line.ts'

type WidgetTypography = NonNullable<Parameters<typeof text>[2]>
const clock: WidgetTypography = { family:'mono', weight:'regular', size:11 }
const meta: WidgetTypography = { ...clock, transform:'uppercase' }
// Event names and places are words, not changing numbers: proportional figures, so "Event 1" has no gap before the 1.
const titleType: WidgetTypography = { weight:'medium', size:14, numerals:'proportional' }
const supporting: WidgetTypography = { weight:'regular', size:13, numerals:'proportional' }
const small: WidgetTypography = { weight:'regular', size:11 }
type Fields = Readonly<Record<string,WidgetRef>>

/**
 * A plain SDK composition shared by schedule and deadline lists. A calendar range paints each card in its calendar's
 * colour (`color`, set once per calendar in Studio, HAK-371); `paintBy` names another field for other sources.
 */
export function eventCard(item:Fields, compact:boolean|'inline', inset=4, paintBy:'color'|'calendarIndex'='color') {
  const hue = item[paintBy]!
  // A calendar's colour stays when tinted (HAK-439); Deadlines' list places follow the tint.
  const tinted = paintBy === 'color' ? keep : {}
  const focus = { typography:meta, accent:true, allDay:item.allDay }
  const title = { ...text(item.title,'title',compact === 'inline' ? {...titleType,size:13} : titleType), accent:true }
  if (compact === 'inline') {
    // One line beside a month: title and start time only (Up Next + Month).
    const line = stack({axis:'horizontal',align:'center',justify:'between',gap:6,fill:true},title,value(item.start,{...focus,format:'time'}))
    return modify(stack({axis:'horizontal',align:'stretch',justify:'start',gap:6},strip(hue,tinted),line),
      padding(inset),background('accentWash'),clip(5),tone(hue,tinted))
  }
  const details = compact
    ? [title,value(item.start,{...focus,format:'relativeTime',typography:clock})]
    : [title,optional(text(item.location,'label',supporting))]
  const summary = stack({axis:'vertical',align:'start',justify:'center',fill:true,gap:1},...details)
  const time = stack({axis:'vertical',align:'end',justify:'center',gap:1},
    value(item.start,{...focus,format:'time'}),
    when(value(item.end,{format:'time',typography:meta}),{field:item.allDay,equals:false}),
  )
  const card = stack({axis:'horizontal',align:'stretch',justify:'between',gap:6},
    strip(hue,tinted),summary,...(compact ? [] : [time]))
  return modify(card,padding(inset),background('accentWash'),clip(5),tone(hue,tinted))
}

/** The Up Next list over any event source: compact cards at 2×2, day groups with a today header above that. */
export function agenda(events:WidgetRef,noun:{one:string; other:string},limit:number,compact:boolean|'inline' = false,cardInset=4,days?:WidgetRef,paintBy:'color'|'calendarIndex'='color') {
  // The list sits at the tile's regular inset (doc 24); it used to add 6 px to the old 8 px default.
  return fitList(events,{
    limit,
    ...(days ? {days} : {}),
    end:item=>item.end,
    sortBy:item=>item.start,
    // Today's heading is the key colour at full strength, as on the Round 3 board.
    leading:today=>paint(value(today,{format:'day',typography:meta}),'accent'),
    ...(compact !== true ? {
      groupBy:(item:Fields)=>item.start,
      heading:(day:WidgetRef)=>value(day,{format:'relativeDay',typography:meta}),
      emptyDay:level(text('No more events','label',small),'tertiary'),
    } : {}),
    remainder:moreLine({ ...noun, marks:paintBy, ...(paintBy === 'color' ? keep : {}) }),
    row:item=>eventCard(item,compact,cardInset,paintBy),
    empty:text('No upcoming events','label',supporting),
  })
}

export function upcoming(key:string,title:string,capability:'calendar.range.v1'|'demo.tasks.v1',noun:{one:string; other:string}) {
  // Calendars ask for the month ahead as a range, so remainders are exact only when the provider covers it (doc 25).
  const source = capability === 'calendar.range.v1'
    ? calendarInput('schedule',{span:'upcoming',maxItems:80},{multiple:{}})
    : input('schedule',capability)
  const events = source.field('events')
  // Deadlines' calendar.events.v1 items have no colour of their own: they keep their place in the list.
  const paintBy = capability === 'calendar.range.v1' ? 'color' : 'calendarIndex'
  // v2's Calendar agenda listed the next 1, 3 or 7 days (default 1). Up Next's Round 3 design rolls on through the
  // month ahead, so All (0) is the default here; the two agenda sizes honour the choice (HAK-354).
  const settings = {
    label:textSetting('Name',title),
    days:choiceSetting('Days',0,[{value:1,label:'1 day'},{value:3,label:'3 days'},{value:7,label:'7 days'},{value:0,label:'All'}]),
  }
  const days = setting(settings,'days')
  return widget(key,'1.0.0',title,[source],{
    // Ranges (doc 36): each list shows as many rows as the tile holds.
    '2x2..2x7':agenda(events,noun,12,true,3,undefined,paintBy),
    '3x2..6x3':agenda(events,noun,8,false,2,undefined,paintBy),
    '3x4..6x9, 4x10..6x10':agenda(events,noun,30,false,4,days,paintBy),
  },settings)
}
