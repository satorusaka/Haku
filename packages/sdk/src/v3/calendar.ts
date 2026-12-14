// Calendar range inputs (doc 25). The widget declares which dates it shows; the host checks the report against them.
import type { V3CalendarRangeRequest, V3Ref } from '@haku/contracts/v3'
import { record } from './sources.ts'

export function calendarInput<const Alias extends string>(alias: Alias, range: V3CalendarRangeRequest) {
  const ref = (path: string) => record({ ref: `${alias}.${path}` }) as V3Ref
  return {
    alias, capability: 'calendar.range.v1' as const, optional: false as const, range: record({ ...range }),
    events: ref('events'),
    field: (name: 'events' | 'calendars' | 'range' | 'coverage' | 'truncated' | 'zone') => ref(name),
  }
}
