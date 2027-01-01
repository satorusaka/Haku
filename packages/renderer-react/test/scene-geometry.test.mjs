import test from 'node:test'
import assert from 'node:assert/strict'
import { arcPath, dotPaths, pathData, sceneNumber, transformMatrix } from '../src/widgets/scene-geometry.ts'
import { deriveSceneClock, clockWords, deriveSun, shortDuration, deriveSweepAngles, sweepPeriods } from '../src/widgets/scene-time.ts'
import { scenePaletteColors } from '../src/widgets/model.ts'

const scope={ '$clock':{hourAngle:304.5,minuteAngle:54,shortTime:'10:09'}, '$index':0 }
const resolve=ref=>ref.split('.').reduce((value,key)=>value?.[key],scope)

test('private scene expressions resolve host clock and repeat values deterministically',()=>{
  assert.equal(sceneNumber({op:'mul',args:[{ref:'$index'},6]},resolve),0)
  assert.equal(sceneNumber({ref:'$clock.hourAngle'},resolve),304.5)
  assert.equal(sceneNumber({op:'div',args:[1,0]},resolve),undefined)
  assert.equal(sceneNumber({op:'mapClamp',args:[50,0,100,0,360]},resolve),180)
})

test('private SVG geometry preserves signed and complete sweeps',()=>{
  assert.match(arcPath(50,50,40,-90,360),/ A 40 40 0 1 1 /)
  assert.match(arcPath(50,50,40,-90,-90),/ 0 0 0 /)
  assert.equal(arcPath(0,0,1,0,0),'')
  assert.equal(arcPath(0,0,1,0,361),undefined)
  assert.equal(pathData([['M',1,2],['Q',3,4,5,6],['Z']],resolve),'M 1 2 Q 3 4 5 6 Z')
})

test('ordered group transforms use logical degrees and explicit pivots',()=>{
  const matrix=transformMatrix([['translate',2,0],['rotate',90,0,0]],resolve)
  assert.equal(matrix,'matrix(0 1 -1 0 0 2)')
})

test('host clock derivation follows pinned instant, timezone and locale',()=>{
  const clock=deriveSceneClock(Date.parse('2026-12-14T02:09:00Z'),'Asia/Singapore','en-GB','h23')
  assert.equal(clock.hourAngle,304.5)
  assert.equal(clock.minuteAngle,54)
  assert.equal(clock.shortTime,'10:09')
  assert.equal(deriveSceneClock(NaN,'UTC'),undefined)
})

test('sweep angles are continuous at the exact instant and phase a linear turn',()=>{
  // 10:09:30.500 in Singapore.
  const now=Date.parse('2026-12-14T02:09:30.500Z')
  const angles=deriveSweepAngles(now,'Asia/Singapore')
  assert.equal(angles.second,183)
  assert.equal(angles.minute,6*(9+30.5/60))
  assert.equal(angles.hour,30*(10+(9+30.5/60)/60))
  assert.equal(deriveSceneClock(now,'Asia/Singapore').secondAngle,180)
  // A turn of each unit's period at its angular speed lands back on the same angle.
  for (const unit of ['hour','minute','second']) {
    const later=deriveSweepAngles(now+sweepPeriods[unit]*1000/4,'Asia/Singapore')
    assert.ok(Math.abs(((later[unit]-angles[unit])%360+360)%360-90)<1e-9,unit)
  }
  assert.equal(deriveSweepAngles(NaN,'UTC'),undefined)
})

test('manifest palette names resolve by theme and tinted key without replacing system paints',()=>{
  const palette={paper:{light:'#f6f0df',dark:'#25282e'},ink:{light:'#202733',dark:'#f4f1e9'},hub:{light:'#2563eb',dark:'#5ca8ff',tinted:'key'},primary:{light:'#111111',dark:'#eeeeee'}}
  assert.deepEqual(scenePaletteColors(palette,'light',false,'#43d5c6'),{paper:'#f6f0df',ink:'#202733',hub:'#2563eb'})
  assert.deepEqual(scenePaletteColors(palette,'dark',true,'#43d5c6'),{paper:'#25282e',ink:'#f4f1e9',hub:'#43d5c6'})
})

test('scene viewports contain fixed sizes and fill measured boxes', async ()=>{
  const { sceneViewport }=await import('../src/widgets/scene-geometry.ts')
  assert.deepEqual(sceneViewport([100,100],undefined),{width:100,height:100,preserve:'xMidYMid meet'})
  assert.deepEqual(sceneViewport([100,100],{width:40,height:300}),{width:100,height:100,preserve:'xMidYMid meet'})
  assert.equal(sceneViewport('fill',undefined),undefined)
  assert.equal(sceneViewport('fill',{width:0,height:20}),undefined)
  assert.deepEqual(sceneViewport('fill',{width:151.996,height:88.004}),{width:152,height:88,preserve:'none'})
  // A fill scene is in layout units: at 150% zoom a 228 × 132 px box is 152 × 88 units, so its marks scale with the page.
  assert.deepEqual(sceneViewport('fill',{width:228,height:132},undefined,1.5),{width:152,height:88,preserve:'none'})
})

test('expression repeat counts floor, clamp to max and suppress invalid input', async ()=>{
  const { repeatCount }=await import('../src/widgets/scene-geometry.ts')
  const size=ref=>({'$scene.height':88,'$scene.width':152})[ref]
  const pitch={count:{op:'div',args:[{ref:'$scene.height'},8]},max:60}
  assert.equal(repeatCount({count:10},size),10)
  assert.equal(repeatCount(pitch,size),11)
  assert.equal(repeatCount(pitch,ref=>ref==='$scene.height'?2000:undefined),60)
  assert.equal(repeatCount(pitch,()=>undefined),undefined)
  assert.equal(repeatCount({count:{op:'sub',args:[0,5]},max:4},size),0)
  assert.equal(repeatCount({count:{ref:'$scene.height'}},size),undefined)
})

test('dash patterns resolve expressions and fall back to solid on invalid lengths', async ()=>{
  const { dashArray }=await import('../src/widgets/scene-geometry.ts')
  const unit=ref=>ref==='$scene.width'?0.75:undefined
  assert.equal(dashArray(undefined,unit),undefined)
  assert.equal(dashArray([4,{op:'mul',args:[4,{ref:'$scene.width'}]}],unit),'4 3')
  assert.equal(dashArray([{ref:'$missing.value'}],unit),undefined)
  assert.equal(dashArray([{op:'sub',args:[0,2]}],unit),undefined)
})

test('scene glides ease in and out and take the short way round a clock', async () => {
  const { easeInOut, glideTarget, glideValue, glideDuration } = await import('../src/widgets/glide-math.ts')
  assert.equal(easeInOut(0), 0)
  assert.equal(easeInOut(1), 1)
  // cubic-bezier(0.77, 0, 0.175, 1) is 0.596 at the midpoint, checked by bisecting the curve directly.
  assert.ok(Math.abs(easeInOut(0.5) - 0.596) < 0.002)
  assert.ok(easeInOut(0.1) < 0.02 && easeInOut(0.9) > 0.98, 'slow at both ends')
  for (let x = 0.05; x < 1; x += 0.05) assert.ok(easeInOut(x) >= easeInOut(x - 0.05))
  // 354° to 0° is a 6° step forward; ordinary values glide straight.
  assert.equal(glideTarget('$clock.minuteAngle', 354, 0), 360)
  assert.equal(glideTarget('$clock.hourAngle', 2, 358), -2)
  assert.equal(glideTarget('level.value', 354, 0), 0)
  const glide = { from: 10, to: 90, reported: 90, start: 1000 }
  assert.equal(glideValue(glide, 1000), 10)
  assert.equal(glideValue(glide, 1000 + glideDuration), 90)
  assert.equal(glideValue(glide, 5000), 90)
})

test('the scene clock names the weekday and day in the display zone and locale', () => {
  // 23:30 UTC on Monday 14 December is already Tuesday 15 in Singapore.
  const clock=deriveSceneClock(Date.parse('2026-12-14T23:30:00Z'),'Asia/Singapore','en-GB')
  assert.equal(clock.weekday,'Tue')
  assert.equal(clock.day,15)
  assert.equal(deriveSceneClock(Date.parse('2026-12-14T23:30:00Z'),'UTC','de-DE').weekday,'Mo.')
})

test('the scene clock gives a 24-hour hour and a PM flag in the display zone, whatever the hour cycle', () => {
  // 23:30 UTC on 14 December is 07:30 the next morning in Singapore.
  const morning=deriveSceneClock(Date.parse('2026-12-14T23:30:00Z'),'Asia/Singapore','en-US','h12')
  assert.equal(morning.hour,7)
  assert.equal(morning.pm,false)
  const evening=deriveSceneClock(Date.parse('2026-12-15T10:05:00Z'),'Asia/Singapore','en-US','h12')
  assert.equal(evening.hour,18)
  assert.equal(evening.pm,true)
  assert.equal(deriveSceneClock(Date.parse('2026-12-15T16:00:00Z'),'Asia/Singapore').hour,0)
  assert.equal(deriveSceneClock(Date.parse('2026-12-15T04:00:00Z'),'Asia/Singapore').pm,true)
})

test('the clock scope has every clock and date field in the household zone, locale and hour cycle (HAK-287)', () => {
  // 07:42 UTC on Tuesday 15 December 2026 is 15:42 in Singapore.
  const at=Date.parse('2026-12-15T07:42:00Z')
  const gb=deriveSceneClock(at,'Asia/Singapore','en-GB','h23',1)
  assert.deepEqual({...gb,hourAngle:undefined,minuteAngle:undefined,secondAngle:undefined,week:undefined},{
    now:'2026-12-15T07:42:00.000Z',today:'2026-12-15',hourAngle:undefined,minuteAngle:undefined,secondAngle:undefined,shortTime:'15:42',hour:15,pm:true,hours:'15',minutes:'42',
    dayPeriod:'pm',h12:false,weekday:'Tue',weekdayLong:'Tuesday',weekdayIndex:1,day:15,month:12,monthShort:'Dec',
    monthLong:'December',year:2026,weekNumber:51,weeksInYear:53,dayOfYear:349,daysInYear:365,
    minute:42,minuteOfDay:942,words:'Just after twenty to four',wordsSentence:'It’s just after twenty to four',dateWords:'Tuesday, the fifteenth of December',daysInMonth:31,week:undefined,
    dayPadded:'15',dateWordsDay:'Tuesday, the fifteenth',dateWordsMonth:'of December',
  })
  const us=deriveSceneClock(at,'Asia/Singapore','en-US','h12',0)
  assert.equal(us.hours,'3')
  assert.equal(us.dayPeriod,'PM')
  assert.equal(us.h12,true)
  assert.equal(us.weekdayIndex,2)
  const morning=deriveSceneClock(Date.parse('2026-12-15T01:05:00Z'),'Asia/Singapore','en-GB','h23')
  assert.deepEqual([morning.hours,morning.minutes],['09','05'])
  const ja=deriveSceneClock(at,'Asia/Tokyo','ja-JP','h12',0)
  assert.deepEqual([ja.hours,ja.dayPeriod,ja.weekdayLong,ja.monthLong,ja.monthShort],['4','午後','火曜日','12月','12月'])
  const jaDay=deriveSceneClock(at,'Asia/Tokyo','ja-JP','h23',0)
  assert.deepEqual([jaDay.shortTime,jaDay.hours,jaDay.minutes],['16:42','16','42'])
  // ISO weeks: 1 January 2027 is a Friday, so it still belongs to week 53 of 2026; 31 December 2024 is week 1 of 2025.
  const newYear=deriveSceneClock(Date.parse('2027-01-01T04:00:00Z'),'UTC')
  assert.deepEqual([newYear.weekNumber,newYear.weeksInYear,newYear.dayOfYear,newYear.year],[53,53,1,2027])
  const leap=deriveSceneClock(Date.parse('2024-12-31T12:00:00Z'),'UTC')
  assert.deepEqual([leap.weekNumber,leap.weeksInYear,leap.dayOfYear,leap.daysInYear],[1,52,366,366])
})

test('the clock week lists seven days in the household week order, across month and year ends (HAK-302)', () => {
  const at=Date.parse('2026-12-15T07:42:00Z')
  const gb=deriveSceneClock(at,'Asia/Singapore','en-GB','h23',1)
  assert.deepEqual(gb.week[0],{weekday:'Mon',weekdayLong:'Monday',weekdayMin:'Mo',narrow:'M',day:14,month:12,today:false,past:true,weekend:false})
  assert.deepEqual(gb.week.map(d=>d.day),[14,15,16,17,18,19,20])
  assert.deepEqual(gb.week.map(d=>d.today),[false,true,false,false,false,false,false])
  assert.deepEqual(gb.week.map(d=>d.weekend),[false,false,false,false,false,true,true])
  // A Sunday-first household starts on Sunday 13; the week crosses into 2027 at the year end, with each day's own month.
  assert.deepEqual(deriveSceneClock(at,'Asia/Singapore','en-US','h12',0).week.map(d=>d.weekdayMin+d.day),['Su13','Mo14','Tu15','We16','Th17','Fr18','Sa19'])
  const newYear=deriveSceneClock(Date.parse('2026-12-31T04:00:00Z'),'Asia/Jerusalem','he-IL','h23',0)
  assert.deepEqual(newYear.week.map(d=>[d.day,d.month]),[[27,12],[28,12],[29,12],[30,12],[31,12],[1,1],[2,1]])
  assert.deepEqual(newYear.week.map(d=>d.weekend),[false,false,false,false,false,true,true]) // Friday and Saturday
  assert.equal(newYear.week[4].today,true)
  const ja=deriveSceneClock(at,'Asia/Tokyo','ja-JP','h23',0)
  assert.deepEqual([ja.week[2].weekday,ja.week[2].weekdayMin,ja.week[2].weekdayLong],['火','火','火曜日'])
  assert.equal(ja.dateWords,'12月15日火曜日')
  assert.deepEqual([ja.dateWordsDay,ja.dateWordsMonth],['12月15日火曜日',''])
  assert.equal(deriveSceneClock(Date.parse('2026-12-05T04:00:00Z'),'UTC').dayPadded,'05')
  assert.equal(ja.words,'16:42') // the phrase table is English; other locales show the time
  assert.equal(deriveSceneClock(Date.parse('2028-02-10T00:00:00Z'),'UTC').daysInMonth,29)
  assert.equal(deriveSceneClock(Date.parse('2026-12-15T15:59:00Z'),'Asia/Singapore').minuteOfDay,1439)
})

test('the time in words rounds to five minutes and says which side it is on (HAK-302)', () => {
  for (const [hour,minute,words] of [[10,40,'Twenty to eleven'],[10,38,'Almost twenty to eleven'],[10,42,'Just after twenty to eleven'],
    [10,15,'Quarter past ten'],[10,30,'Half past ten'],[10,25,'Twenty-five past ten'],[10,5,'Five past ten'],[10,55,'Five to eleven'],
    [23,58,'Almost twelve o’clock'],[0,2,'Just after twelve o’clock'],[12,0,'Twelve o’clock'],[15,1,'Just after three o’clock']])
    assert.equal(clockWords(hour,minute),words,`${hour}:${minute}`)
})

test('the sun scope places today on a dial and counts down to the next sunrise or sunset (HAK-302)', () => {
  // Singapore, Tuesday 15 December 2026: sunrise 06:58, sunset 19:05.
  const sun={rising:'2026-12-14T22:58:00Z',setting:'2026-12-15T11:05:00Z',nextRising:'2026-12-15T22:58:30Z',nextSetting:'2026-12-15T11:05:00Z'}
  const day=deriveSun(sun,Date.parse('2026-12-15T07:42:00Z'),'Asia/Singapore')
  assert.deepEqual([day.riseHour,day.setHour,day.daylight,day.minutesToNext],[6.967,19.083,true,203])
  assert.equal(day.untilNext,shortDuration(203,'en-GB'))
  assert.deepEqual([day.riseTime,day.setTime],['06:58','19:05'])
  assert.deepEqual(['riseTime','setTime'].map(k=>deriveSun(sun,Date.parse('2026-12-15T07:42:00Z'),'Asia/Singapore','en-US','h12')[k]),['6:58 AM','7:05 PM'])
  // After sunset today's times stay put, and the countdown runs to tomorrow's sunrise.
  const night=deriveSun({...sun,nextSetting:'2026-12-16T11:05:30Z'},Date.parse('2026-12-15T14:42:00Z'),'Asia/Singapore')
  assert.deepEqual([night.riseHour,night.setHour,night.daylight,night.minutesToNext],[6.967,19.083,false,496])
  assert.equal(night.nextRising,sun.nextRising)
  // Polar night or no location: every field is absent.
  assert.deepEqual(Object.values(deriveSun({nextRising:null,nextSetting:null,rising:null,setting:null},0,'UTC')).filter(v=>v!==undefined),[])
  assert.deepEqual(Object.values(deriveSun(undefined,0,'UTC')).filter(v=>v!==undefined),[])
  // A next event already past (stale host data) is not counted down to.
  assert.equal(deriveSun({...sun,nextRising:'2026-12-14T22:58:00Z'},Date.parse('2026-12-15T12:00:00Z'),'Asia/Singapore').minutesToNext,undefined)
})

test('waits read as hours and minutes', () => {
  // Node has no Intl.DurationFormat, so this is the fallback; Chromium formats with the locale's narrow units.
  if (!Intl.DurationFormat) {
    assert.equal(shortDuration(496,'en-GB'),'8 h 16 m')
    assert.equal(shortDuration(45,'en-GB'),'45 m')
  } else assert.match(shortDuration(496,'en-GB'),/8.*16/)
})

test('a fixed scene sits centred, or at the start or end of the spare axis with align (Year page bars)',async()=>{
  const { sceneViewport }=await import('../src/widgets/scene-geometry.ts')
  assert.equal(sceneViewport([280,68],{width:700,height:400}).preserve,'xMidYMid meet')
  assert.equal(sceneViewport([280,68],{width:700,height:400},'end').preserve,'xMaxYMax meet')
  assert.equal(sceneViewport([280,68],{width:700,height:400},'start').preserve,'xMinYMin meet')
  assert.equal(sceneViewport('fill',{width:700,height:400},'end').preserve,'none')
})

test('a trim draws part of a stroke, and nothing of it when no part is left (HAK-735)', async () => {
  const { trimStroke }=await import('../src/widgets/scene-geometry.ts')
  const none=()=>undefined
  assert.equal(trimStroke(undefined,none),undefined)
  assert.equal(trimStroke([0,1],none),undefined)
  assert.deepEqual(trimStroke([0.25,0.75],none),{pathLength:1,strokeDasharray:'0.5 2',strokeDashoffset:'-0.25'})
  // Past either end counts as the end. A round cap would leave a dot, so an empty part draws nothing.
  assert.deepEqual(trimStroke([-1,0.5],none),{pathLength:1,strokeDasharray:'0.5 2',strokeDashoffset:'0'})
  assert.equal(trimStroke([0,0],none),null)
  assert.equal(trimStroke([0.6,0.4],none),null)
  assert.equal(trimStroke([0,{ref:'missing'}],none),null)
})

test('a dot pattern draws one path per fill, each dot in the middle of its place',()=>{
  assert.deepEqual(dotPaths('.2a\nb',10,20,4,3),['M16 22h0M20 22h0','M12 26h0',undefined])
  // Letters without a fill are left out, and a pattern that can't be read draws nothing.
  assert.deepEqual(dotPaths('ab',0,0,1,1),['M0.5 0.5h0'])
  assert.deepEqual(dotPaths('a?',0,0,1,1),[])
  assert.deepEqual(dotPaths('a'.repeat(4097),0,0,1,1),[])
})
