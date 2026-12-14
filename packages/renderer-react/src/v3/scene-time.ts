/** Derive clock bindings from authoritative host time; callers decide whether time is live or pinned. */
export function deriveSceneClock(now:number,timeZone:string,locale='en-GB',hourCycle:'h12'|'h23'='h23') {
  if (!Number.isFinite(now)) return undefined
  try {
    const parts=new Intl.DateTimeFormat(locale,{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now)
    const get=(name:string)=>Number(parts.find(part=>part.type===name)?.value)
    const hour=get('hour'),minute=get('minute'),second=get('second')
    if (![hour,minute,second].every(Number.isFinite)) return undefined
    const label=new Intl.DateTimeFormat(locale,{timeZone,hour:hourCycle==='h12'?'numeric':'2-digit',minute:'2-digit',hourCycle}).format(now)
    return { hourAngle:30*(hour%12+minute/60),minuteAngle:6*minute,shortTime:label }
  } catch { return undefined }
}
