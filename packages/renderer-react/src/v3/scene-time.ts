import { isoWeek } from '@haku/contracts/v3'
function wallClock(now:number,timeZone:string) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now)
  const get=(name:string)=>Number(parts.find(part=>part.type===name)?.value)
  const hour=get('hour'),minute=get('minute'),second=get('second')
  return [hour,minute,second].every(Number.isFinite) ? {hour,minute,second} : undefined
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(locale:string,options:Intl.DateTimeFormatOptions) {
  const key=locale+JSON.stringify(options)
  let format=formatters.get(key)
  if (!format) formatters.set(key,format=new Intl.DateTimeFormat(locale,options))
  return format
}
const part=(parts:Intl.DateTimeFormatPart[],type:Intl.DateTimeFormatPartTypes)=>parts.find(item=>item.type===type)?.value

/**
 * Derive the `$clock` scope (HAK-287) from authoritative host time; callers decide whether time is live or pinned.
 * Every field is in the household time zone, locale, hour cycle and first weekday (0 Sunday, 1 Monday).
 */
export function deriveSceneClock(now:number,timeZone:string,locale='en-GB',hourCycle:'h12'|'h23'='h23',firstWeekday=1) {
  if (!Number.isFinite(now)) return undefined
  try {
    const wall=wallClock(now,timeZone)
    if (!wall) return undefined
    const {hour,minute,second}=wall
    const time=formatter(locale,{timeZone,hour:hourCycle==='h12'?'numeric':'2-digit',minute:'2-digit',hourCycle})
    const timeParts=time.formatToParts(now)
    const civil=formatter('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
    const year=Number(part(civil,'year')),month=Number(part(civil,'month')),day=Number(part(civil,'day'))
    // Names are formatted on their own (weekday with the day, as on a calendar) so each is in its standalone form.
    // Months are formatted whole: some locales split the name into parts (ja: 12 + 月).
    const name=(options:Intl.DateTimeFormatOptions,type:Intl.DateTimeFormatPartTypes)=>part(formatter(locale,{timeZone,...options}).formatToParts(now),type)
    const whole=(options:Intl.DateTimeFormatOptions)=>formatter(locale,{timeZone,...options}).format(now)
    const dayPeriod=part(formatter(locale,{timeZone,hour:'numeric',hourCycle:'h12'}).formatToParts(now),'dayPeriod')
    const weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay()
    const leap=(year%4===0&&year%100!==0)||year%400===0
    const dayOfYear=Math.round((Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/86_400_000)+1
    return { hourAngle:30*(hour%12+minute/60),minuteAngle:6*minute,secondAngle:6*second,shortTime:time.format(now),hour,pm:hour>=12,
      hours:part(timeParts,'hour'),minutes:part(timeParts,'minute'),...(dayPeriod?{dayPeriod}:{}),h12:hourCycle==='h12',
      weekday:name({weekday:'short',day:'numeric'},'weekday'),weekdayLong:whole({weekday:'long'}),weekdayIndex:(weekday-firstWeekday+7)%7,
      day,month,monthShort:whole({month:'short'}),monthLong:whole({month:'long'}),year,...isoWeek(year,month,day),
      dayOfYear,daysInYear:leap?366:365 }
  } catch { return undefined }
}

export type SweepAngles = { hour:number; minute:number; second:number }
/** Seconds one full turn takes for each sweep unit. */
export const sweepPeriods:SweepAngles = { hour:43_200, minute:3_600, second:60 }

/** Continuous hand angles at an exact instant, for phasing CSS sweeps. Zone offsets are whole seconds, so milliseconds carry over. */
export function deriveSweepAngles(now:number,timeZone:string):SweepAngles | undefined {
  if (!Number.isFinite(now)) return undefined
  try {
    const wall=wallClock(now,timeZone)
    if (!wall) return undefined
    const seconds=wall.second+((now%1000)+1000)%1000/1000
    const minutes=wall.minute+seconds/60
    return { hour:30*(wall.hour%12+minutes/60), minute:6*minutes, second:6*seconds }
  } catch { return undefined }
}
