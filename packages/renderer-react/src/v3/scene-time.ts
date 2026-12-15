function wallClock(now:number,timeZone:string) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now)
  const get=(name:string)=>Number(parts.find(part=>part.type===name)?.value)
  const hour=get('hour'),minute=get('minute'),second=get('second')
  return [hour,minute,second].every(Number.isFinite) ? {hour,minute,second} : undefined
}

/** Derive clock bindings from authoritative host time; callers decide whether time is live or pinned. */
export function deriveSceneClock(now:number,timeZone:string,locale='en-GB',hourCycle:'h12'|'h23'='h23') {
  if (!Number.isFinite(now)) return undefined
  try {
    const wall=wallClock(now,timeZone)
    if (!wall) return undefined
    const {hour,minute,second}=wall
    const label=new Intl.DateTimeFormat(locale,{timeZone,hour:hourCycle==='h12'?'numeric':'2-digit',minute:'2-digit',hourCycle}).format(now)
    const date=new Intl.DateTimeFormat(locale,{timeZone,weekday:'short',day:'numeric'}).formatToParts(now)
    const weekday=date.find(part=>part.type==='weekday')?.value,day=Number(date.find(part=>part.type==='day')?.value)
    return { hourAngle:30*(hour%12+minute/60),minuteAngle:6*minute,secondAngle:6*second,shortTime:label,hour,pm:hour>=12,
      ...(weekday?{weekday}:{}),...(Number.isInteger(day)?{day}:{}) }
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
