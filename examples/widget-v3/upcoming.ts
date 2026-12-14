import { background, clip, fitList, input, modify, optional, padding, stack, strip, text, tone, value, when, widget } from '@haku/sdk/v3'
import type { V3Ref } from '@haku/sdk/v3'

type V3Typography = NonNullable<Parameters<typeof text>[2]>
const clock: V3Typography = { family:'mono', weight:'regular', size:11 }
const meta: V3Typography = { ...clock, transform:'uppercase' }
const titleType: V3Typography = { weight:'medium', size:14 }
const supporting: V3Typography = { weight:'regular', size:13 }
const small: V3Typography = { weight:'regular', size:11 }
type Fields = Readonly<Record<string,V3Ref>>

/** A plain SDK composition shared by schedule and deadline lists. */
export function eventCard(item:Fields, compact:boolean, inset=4) {
  const focus = { typography:meta, accent:true, allDay:item.allDay }
  const title = { ...text(item.title,'title',titleType), accent:true }
  const details = compact
    ? [title,value(item.start,{...focus,format:'relativeTime',typography:clock})]
    : [title,optional(text(item.location,'label',supporting))]
  const summary = stack({axis:'vertical',align:'start',justify:'center',fill:true,gap:1},...details)
  const time = stack({axis:'vertical',align:'end',justify:'center',gap:1},
    value(item.start,{...focus,format:'time'}),
    when(value(item.end,{format:'time',typography:meta}),{field:item.allDay,equals:false}),
  )
  const card = stack({axis:'horizontal',align:'stretch',justify:'between',gap:6},
    strip(item.calendarIndex),summary,...(compact ? [] : [time]))
  return modify(card,padding(inset),background('accentWash'),clip(5),tone(item.calendarIndex))
}

export function upcoming(key:string,title:string,capability:'calendar.events.v1'|'demo.tasks.v1',noun:{one:string; other:string}) {
  const source = input('schedule',capability)
  // The list sits at the tile's regular inset (doc 24); it used to add 6 px to the old 8 px default.
  const list = (limit:number,compact = false, cardInset=4) => (fitList(source.field('events'),{
    limit,
    end:item=>item.end,
    sortBy:item=>item.start,
    leading:today=>value(today,{format:'day',typography:meta,accent:true}),
    ...(!compact ? {
      groupBy:(item:Fields)=>item.start,
      heading:(day:V3Ref)=>value(day,{format:'relativeDay',typography:meta}),
      emptyDay:text('No more events','label',small),
    } : {}),
    remainderBy:item=>item.calendarIndex,
    remainderNoun:noun,
    row:item=>eventCard(item,compact,cardInset),
    empty:text('No upcoming events','label',supporting),
  }))
  return widget(key,'1.0.0',title,[source],{
    '2x2':list(2,true),
    '4x2':list(6,false,2),
    '4x4':list(12),
    '4x6':list(16),
  })
}
