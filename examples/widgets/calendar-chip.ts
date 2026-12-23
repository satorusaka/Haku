import { background, clip, modify, padding, stack, strip, text, tone } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'

type Fields = Readonly<Record<string,WidgetRef>>
/** A calendar's colour tells its events apart, so it stays in tinted appearance too (HAK-439). */
export const keep = { tinted:'keep' } as const
/** An event in a month or week lane: calendar strip and title on a wash of the calendar colour (Round 3). */
export function eventChip(item:Fields) {
  const title = { ...text(item.title,'title',{ weight:'regular', size:8, numerals:'proportional' }), accent:true }
  return modify(stack({axis:'horizontal',align:'stretch',justify:'start',gap:2},strip(item.color,keep),title),
    padding(1),background('accentWash'),clip(2),tone(item.color,keep))
}
