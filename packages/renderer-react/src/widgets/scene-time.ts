import { isoWeek } from '@haku/contracts/widgets'
function wallClock(now:number,timeZone:string) {
  // Formatters are cached (formatter() below): building one costs far more than using it, and a tile asks per render.
  const parts=formatter('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now)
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
const NUMBERS=['twelve','one','two','three','four','five','six','seven','eight','nine','ten','eleven']
const ORDINALS=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth',
  'thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth']
const ordinal=(day:number)=>day<=20 ? ORDINALS[day-1]! : day===30 ? 'thirtieth' : (day<30 ? 'twenty-' : 'thirty-')+ORDINALS[day%10-1]
/** English time in words, to the nearest five minutes: "Quarter past ten", "Almost twenty to eleven",
 * "Just after twelve o’clock". Every phrase names a clock hour, so noon and midnight read "Twelve o’clock". */
export function clockWords(hour:number,minute:number,capital=true) {
  const five=Math.round(minute/5)*5
  const near=minute===five ? '' : minute<five ? 'almost ' : 'just after '
  const now=NUMBERS[hour%12]!, next=NUMBERS[(hour+1)%12]!
  const phrase=five===0 ? now+' o’clock' : five===60 ? next+' o’clock' : five===15 ? 'quarter past '+now : five===30 ? 'half past '+now
    : five===45 ? 'quarter to '+next : five<30 ? ['five','ten','','twenty','twenty-five'][five/5-1]+' past '+now
    : ['twenty-five','twenty','','ten','five'][five/5-7]+' to '+next
  const text=near+phrase
  return capital ? text[0]!.toUpperCase()+text.slice(1) : text
}

/** The locale's weekend days as JavaScript weekdays (0 Sunday), from Intl week info where the engine has it. */
function weekendDays(locale:string) {
  try {
    const info=(new Intl.Locale(locale) as Intl.Locale & {getWeekInfo?:()=>{weekend:number[]},weekInfo?:{weekend:number[]}})
    const weekend=info.getWeekInfo?.().weekend ?? info.weekInfo?.weekend
    if (weekend?.length) return weekend.map(day=>day%7)
  } catch { /* fall through */ }
  return [6,0]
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
    const index=(weekday-firstWeekday+7)%7
    // HAK-302: this week's days are civil dates, named in UTC at noon so no zone or DST shift can move them.
    const weekend=weekendDays(locale)
    const week=Array.from({length:7},(_,i)=>{
      const date=new Date(Date.UTC(year,month-1,day+i-index,12))
      const named=(options:Intl.DateTimeFormatOptions,type:Intl.DateTimeFormatPartTypes)=>part(formatter(locale,{timeZone:'UTC',...options}).formatToParts(date),type) ?? ''
      const short=named({weekday:'short',day:'numeric'},'weekday')
      return { weekday:short,weekdayLong:formatter(locale,{timeZone:'UTC',weekday:'long'}).format(date),
        weekdayMin:Array.from(short.replace(/\.$/,'')).slice(0,2).join(''),narrow:named({weekday:'narrow',day:'numeric'},'weekday'),
        day:date.getUTCDate(),month:date.getUTCMonth()+1,today:i===index,past:i<index,weekend:weekend.includes(date.getUTCDay()) }
    })
    const english=locale.toLowerCase().startsWith('en')
    const weekdayLong=whole({weekday:'long'}),monthLong=whole({month:'long'})
    const daysInMonth=new Date(Date.UTC(year,month,0)).getUTCDate()
    const leap=(year%4===0&&year%100!==0)||year%400===0
    const dayOfYear=Math.round((Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/86_400_000)+1
    return { now:new Date(now).toISOString(),today:part(civil,'year')+'-'+part(civil,'month')+'-'+part(civil,'day'),hourAngle:30*(hour%12+minute/60),minuteAngle:6*minute,secondAngle:6*second,shortTime:time.format(now),hour,pm:hour>=12,
      hours:part(timeParts,'hour'),minutes:part(timeParts,'minute'),...(dayPeriod?{dayPeriod}:{}),h12:hourCycle==='h12',
      weekday:name({weekday:'short',day:'numeric'},'weekday'),weekdayLong,weekdayIndex:index,
      minute,minuteOfDay:hour*60+minute,words:english ? clockWords(hour,minute) : time.format(now),
      wordsSentence:english ? 'It’s '+clockWords(hour,minute,false) : time.format(now),
      dateWords:english ? weekdayLong+', the '+ordinal(day)+' of '+monthLong : whole({weekday:'long',day:'numeric',month:'long'}),
      // The same date in two parts for a two-line setting; other locales keep the whole date in the first part.
      dateWordsDay:english ? weekdayLong+', the '+ordinal(day) : whole({weekday:'long',day:'numeric',month:'long'}),
      dateWordsMonth:english ? 'of '+monthLong : '',
      daysInMonth,week,day,dayPadded:String(day).padStart(2,'0'),month,monthShort:whole({month:'short'}),monthLong,year,
      ...(({week:weekNumber,weeksInYear})=>({weekNumber,weeksInYear}))(isoWeek(year,month,day)),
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

/** Local hour of the day of an instant, such as 6.97 for 06:58, in the household time zone. */
function localHour(at:number,timeZone:string) {
  const wall=wallClock(at,timeZone)
  return wall ? Math.round((wall.hour+wall.minute/60+wall.second/3600)*1000)/1000 : undefined
}
const durations = new Map<string, {format:(duration:object)=>string}>()
/** A wait as hours and minutes in the display's language ("8 h 16 m", "45 m"), with Intl.DurationFormat where the engine has it. */
export function shortDuration(minutes:number,locale:string) {
  const hours=Math.floor(minutes/60), rest=minutes%60
  const Duration=(Intl as unknown as {DurationFormat?:new (locale:string,options:object)=>{format:(duration:object)=>string}}).DurationFormat
  if (Duration) try {
    let format=durations.get(locale)
    if (!format) durations.set(locale,format=new Duration(locale,{style:'narrow'}))
    return format.format(hours ? {hours,minutes:rest} : {minutes:rest})
  } catch { /* fall through */ }
  return hours ? `${hours} h ${rest} m` : `${rest} m`
}

type HostSun = { nextRising:string|null; nextSetting:string|null; rising?:string|null; setting?:string|null }
/**
 * Derive the `$sun` scope (doc 29, HAK-302) from the host's sunrise and sunset instants and authoritative host time.
 * Fields are absent where the sun doesn't rise or set; a next event already in the past (stale host data) is dropped.
 */
export function deriveSun(sun:HostSun|undefined,now:number,timeZone:string,locale='en-GB',hourCycle:'h12'|'h23'='h23') {
  const at=(value:string|null|undefined)=>{ const time=value ? Date.parse(value) : NaN; return Number.isFinite(time) ? time : undefined }
  const rising=at(sun?.rising),setting=at(sun?.setting)
  const nextRising=at(sun?.nextRising),nextSetting=at(sun?.nextSetting)
  const upcoming=[nextRising,nextSetting].filter((time):time is number=>time!==undefined&&time>now)
  const next=upcoming.length ? Math.min(...upcoming) : undefined
  const minutesToNext=next===undefined ? undefined : Math.max(0,Math.floor((next-now)/60_000))
  // HAK-273: today's times as the household shows them, so a scene can label a dial or curve without formatting.
  const shown=(time:number|undefined)=>{
    if (time===undefined) return undefined
    try { return formatter(locale,{timeZone,hour:hourCycle==='h12'?'numeric':'2-digit',minute:'2-digit',hourCycle}).format(time) } catch { return undefined }
  }
  return {
    riseTime:shown(rising),setTime:shown(setting),
    nextRising:sun?.nextRising ?? undefined,nextSetting:sun?.nextSetting ?? undefined,
    rising:sun?.rising ?? undefined,setting:sun?.setting ?? undefined,
    riseHour:rising===undefined ? undefined : localHour(rising,timeZone),
    setHour:setting===undefined ? undefined : localHour(setting,timeZone),
    daylight:rising===undefined||setting===undefined ? undefined : now>=rising&&now<setting,
    minutesToNext,untilNext:minutesToNext===undefined ? undefined : shortDuration(minutesToNext,locale),
  }
}
