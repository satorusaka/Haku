import { background, clip, modify, padding, stack, strip, text, tone } from '@haku/sdk/v3'
import type { V3Ref } from '@haku/sdk/v3'

type Fields = Readonly<Record<string,V3Ref>>
/** An event in a month or week lane: calendar strip and title on a wash of the calendar colour (Round 3). */
export function eventChip(item:Fields) {
  const title = { ...text(item.title,'title',{ weight:'regular', size:8, numerals:'proportional' }), accent:true }
  return modify(stack({axis:'horizontal',align:'stretch',justify:'start',gap:2},strip(item.calendarIndex),title),
    padding(1),background('accentWash'),clip(2),tone(item.calendarIndex))
}
