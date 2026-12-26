import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, entries, fitPrefix, formatValue, read, tileStatus } from '../src/widgets/model.ts'
import { IntentStream, confirms, resolvePolicy } from '../src/widgets/stream.ts'

test('list fit preserves complete groups and reserves measured footer (document 14)', () => {
  for (const [height, one, four] of [[120,4,2],[90,2,1]]) {
    for (const [rows,count] of [[[38,22,22,22],one],[[38,38,38,38],four]]) {
      assert.deepEqual(fitPrefix(rows,height,16), { count,remaining:4-count,overflow:false })
    }
  }
  assert.equal(fitPrefix([38,22],120,16,6).remaining,4)
  assert.equal(fitPrefix([38,22],120,16,6,false).remaining,null)
  assert.equal(fitPrefix([38],10,16).overflow,true)
})

const env = environment('4x2',{ timeZone:'Asia/Singapore', now:Date.parse('2026-12-12T16:00:00Z') })
const ref = ref => ({ref})

test('grouped lists keep ongoing items and omit exclusive ends at local midnight', () => {
  const items = [
    { start:'2026-12-12T23:00:00+08:00', end:'2026-12-13T00:00:00+08:00' },
    { start:'2026-12-14T00:00:00+08:00', end:'2026-12-15T00:00:00+08:00' },
    { start:'2026-12-12T23:00:00+08:00', end:'2026-12-13T02:00:00+08:00' },
    { start:'2026-12-14T09:00:00+08:00', end:'2026-12-14T10:00:00+08:00' },
  ]
  items.push({...items[3], title:'Same start'})
  const filtered = entries({source:ref('items'),where:ref('$item.keep')},
    {items:[{keep:false},{keep:true},{keep:false}]},env)
  assert.deepEqual(filtered.map(item=>item.row.$index),[1])
  const result = entries({ source:ref('items'),end:ref('$item.end'),groupBy:ref('$item.start') },{items},env)
  assert.deepEqual(result.map(x=>x.heading),[true,true,false,false])
  assert.deepEqual(result.map(x=>x.row.$item),[items[2],items[1],items[3],items[4]])
  assert.equal(formatValue({format:'time',value:ref('$item.start'),allDay:true},result[1].row,env),'All day')
  assert.match(formatValue({format:'time',value:ref('$item.start')},result[2].row,{...env,hourCycle:'h12',locale:'en-US'}),/9:00 AM/)
})

test('expressions resolve own fields only, preserve zero and respect digits and locale', () => {
  const node = { value:ref('sensor.value'), unit:ref('sensor.unit'), digits:ref('$settings.digits') }
  assert.equal(read(ref('sensor.toString'),{sensor:{}}),undefined)
  assert.equal(formatValue(node,{sensor:{value:0}},env),'0')
  assert.equal(formatValue(node,{sensor:{value:-18.3,unit:'°C'},$settings:{digits:2}},env),'-18.30 °C')
  assert.equal(formatValue(node,{sensor:null},env),'—')
  assert.equal(formatValue(node,{sensor:{value:22.8}}, {...env,locale:'de-DE'}),'22,8')
})

test('policies are independently selected per allowed pair and fail closed', () => {
  for (const send of ['release','continuous']) for (const feedback of ['confirmed','optimistic']) {
    const requested = { send, feedback }
    assert.deepEqual(resolvePolicy(requested,[requested]),requested)
    assert.equal(resolvePolicy(requested,[]),undefined)
    assert.deepEqual(resolvePolicy(requested),{send:'release',feedback:'confirmed'})
  }
})

test('stream retains only latest pending intent and enforces interval after acknowledgement', async () => {
  const sent = []
  let resolve,now=50,pending
  const stream = new IntentStream(value=>new Promise(r=>{sent.push(value); resolve=r}),assert.fail,150,()=>now,
    (run,ms)=>{ pending={run,ms}; return ()=>{pending=null} })
  stream.queue(40)
  now = 100
  stream.queue(50)
  stream.queue(70)
  assert.deepEqual(sent,[40])
  resolve()
  await Promise.resolve()
  assert.equal(pending.ms,100)
  now = 200
  pending.run()
  assert.deepEqual(sent,[40,70])
  stream.queue(80)
  stream.dispose()
  resolve()
  await Promise.resolve()
  assert.deepEqual(sent,[40,70])
})

test('rejection cancels queued requests, stale streams cannot dispatch or emit errors', async () => {
  for (const disposed of [true,false]) {
    const sent = []
    let reject,errors=0
    const stream = new IntentStream(value=>new Promise((_,r)=>{sent.push(value);reject=r}),()=>errors++,0)
    stream.queue(90)
    stream.queue(100)
    if (disposed) stream.dispose()
    reject()
    await Promise.resolve()
    assert.deepEqual(sent,[90])
    assert.equal(errors,disposed?0:1)
  }
})

test('date-only rows use local civil dates and relative clock labels survive DST', () => {
  const zone = environment('4x2',{ timeZone:'America/New_York', now:Date.parse('2026-03-07T23:30:00-05:00') })
  const expired = { start:'2026-03-06', end:'2026-03-07' }
  const allDay = { start:'2026-03-08', end:'2026-03-09' }
  const timed = { start:'2026-03-08T09:00:00-04:00', end:'2026-03-08T10:00:00-04:00' }
  const result = entries({
    source:ref('items'),end:ref('$item.end'),groupBy:ref('$item.start'),sortBy:ref('$item.start'),
  },{items:[timed,expired,allDay]},zone)
  assert.deepEqual(result.map(row=>row.key),['2026-03-08','2026-03-08'])
  assert.deepEqual(result.map(row=>row.row.$item),[allDay,timed])
  assert.match(formatValue({format:'day',value:ref('$group.key')},result[0].row,zone),/Sun 8 Mar/)
  assert.equal(formatValue({format:'relativeDay',value:ref('$group.key')},result[0].row,zone),'tomorrow')
  assert.equal(formatValue({format:'relativeTime',value:ref('$item.start')},result[1].row,zone),'Tomorrow 09:00')
})

test('minutes count down to an instant, rounded down, and name zero (bus departures)', () => {
  const at = minutes => new Date(env.now + minutes * 60000).toISOString()
  const node = { format:'duration', direction:'until', style:'minutes', value:ref('next'), words:{ zero:'Arr' }, fallback:'—' }
  assert.equal(formatValue(node,{ next:at(6.9) },env),'6')
  assert.equal(formatValue(node,{ next:at(0.5) },env),'Arr')
  assert.equal(formatValue(node,{ next:at(-2) },env),'Arr')
  assert.equal(formatValue({ ...node, unit:'min' },{ next:at(12.2) },env),'12 min')
  assert.equal(formatValue(node,{ next:null },env),'—')
  assert.equal(formatValue(node,{ next:'soon' },env),'—')
})

test('tile status: required stale or unavailable inputs set the widget status, optional ones never do (doc 27)', () => {
  const now = Date.parse('2026-12-15T08:00:00Z')
  const resource = (availability, extra = {}) => ({ id:'r', label:'R', capability:'sensor.number.v1', report:{ value:1 }, actions:[], availability, complete:true, ...extra })
  const manifest = { inputs:{ a:{ capability:'sensor.number.v1' }, b:{ capability:'sensor.number.v1', optional:true } } }
  assert.deepEqual(tileStatus(manifest, { a:resource('ready'), b:resource('unavailable') }, now),
    { stale:false, unavailable:false, loading:false, inputs:{ a:{ stale:false, unavailable:false, loading:false }, b:{ stale:false, unavailable:true, loading:false } } })
  const stale = tileStatus(manifest, { a:resource('stale', { asOf:'2026-12-15T07:42:00Z' }), b:resource('ready', { asOf:'2026-12-15T07:00:00Z' }) }, now)
  assert.deepEqual([stale.stale, stale.unavailable, stale.asOf], [true, false, '2026-12-15T07:42:00Z'])
  assert.equal(tileStatus(manifest, { a:resource('unavailable') }, now).unavailable, true)
  // Doc 30: a bound input waiting for its first report is loading, never stale or unavailable.
  const waiting = tileStatus(manifest, { a:resource('loading', { report:null }), b:resource('loading', { report:null }) }, now)
  assert.deepEqual([waiting.loading, waiting.stale, waiting.unavailable, waiting.inputs.b.loading], [true, false, false, true])
  // Unbound inputs are Studio's setup concern, not a tile state.
  assert.deepEqual(tileStatus(manifest, {}, now), { stale:false, unavailable:false, loading:false, inputs:{ a:{ stale:false, unavailable:false, loading:false }, b:{ stale:false, unavailable:false, loading:false } } })
  // A history report past freshUntil is stale even when the binding says ready, and its own asOf is used.
  const history = { inputs:{ h:{ capability:'history.sample.v1' } } }
  const report = { asOf:'2026-12-15T07:30:00Z', freshUntil:'2026-12-15T07:45:00Z' }
  const expired = tileStatus(history, { h:{ ...resource('ready'), capability:'history.sample.v1', report } }, now)
  assert.deepEqual([expired.stale, expired.asOf], [true, '2026-12-15T07:30:00Z'])
  assert.equal(tileStatus(history, { h:{ ...resource('ready'), capability:'history.sample.v1', report } }, Date.parse('2026-12-15T07:40:00Z')).stale, false)
})

test('a tile is bare only when its declared background setting is off (HAK-272)', async () => {
  const { showsBackground } = await import('../src/widgets/model.ts')
  const background = { kind:'background', label:'Background', default:true }
  assert.equal(showsBackground({ settings:{} }, { background:false }), true)
  assert.equal(showsBackground({ settings:{ background } }), true)
  assert.equal(showsBackground({ settings:{ background } }, { background:false }), false)
  assert.equal(showsBackground({ settings:{ background:{ ...background, default:false } } }), false)
  assert.equal(showsBackground({ settings:{ background } }, { background:'no' }), true)
})

test('clock demand follows the fields a layout reads: minute fields tick every minute, date fields at midnight (HAK-287)', async () => {
  const { sceneClockDemand } = await import('../src/widgets/model.ts')
  const tile = root => ({ formatVersion: 1, key: 'demo.clock', release: '1.0.0', title: 'Clock', inputs: {}, settings: {}, layouts: [{ footprint: '2x2', root }] })
  const text = name => ({ type: 'text', text: { ref: '$clock.' + name } })
  assert.equal(sceneClockDemand(tile({ type: 'column', children: [text('day'), text('monthLong'), text('weekNumber'), text('week.2.day'), text('dateWords')] }), '2x2'), 'midnight')
  // HAK-302: the week as a list is a date field; the time in words and minute of the day change every minute.
  assert.equal(sceneClockDemand(tile({ type: 'fitList', source: { ref: '$clock.week' }, limit: 7, row: { type: 'text', text: { ref: '$item.weekday' } } }), '2x2'), 'midnight')
  assert.equal(sceneClockDemand(tile({ type: 'column', children: [text('words'), text('day')] }), '2x2'), 'minute')
  assert.equal(sceneClockDemand(tile({ type: 'value', value: { ref: '$clock.minuteOfDay' } }), '2x2'), 'minute')
  assert.equal(sceneClockDemand(tile({ type: 'column', children: [text('day'), { type: 'value', value: { ref: '$clock.minutes' } }] }), '2x2'), 'minute')
  assert.equal(sceneClockDemand(tile({ ...text('dayPeriod'), when: [{ field: { ref: '$clock.h12' }, equals: true }] }), '2x2'), 'minute')
  assert.equal(sceneClockDemand(tile(text('year')), '2x2'), 'midnight')
  // HAK-302: daylight and the countdown follow the clock; today's sunrise hour changes once a day.
  assert.equal(sceneClockDemand(tile({ type: 'text', text: { ref: '$sun.untilNext' } }), '2x2'), 'minute')
  assert.equal(sceneClockDemand(tile({ type: 'value', value: { ref: '$sun.riseHour' } }), '2x2'), 'midnight')
  assert.equal(sceneClockDemand(tile({ type: 'text', text: 'Hi' }), '2x2'), undefined)
})

test('elapsed values read as v2: whole minutes, hours, then days (HAK-310)', () => {
  const at = Date.parse('2026-12-02T09:41:00Z')
  const since = minutes => ({ since: new Date(at - minutes * 60_000).toISOString() })
  const node = { type:'value', value:ref('since'), format:'duration', direction:'since', style:'largest' }
  const local = { ...env, now:at, locale:'en-GB' }
  const unit = (amount, unit, unitDisplay = 'short') => new Intl.NumberFormat('en-GB', { style:'unit', unit, unitDisplay }).format(amount)
  assert.equal(formatValue(node, since(12), local), unit(12, 'minute'))
  assert.equal(formatValue(node, since(185), local), unit(3, 'hour'))
  assert.equal(formatValue(node, since(2 * 1440 + 5), local), unit(2, 'day', 'long'))
  assert.equal(formatValue(node, { since:null }, local), '—')
})

test('a fitted list keeps only matching rows and pins others first, each part in order (HAK-346)', () => {
  const rows = [{ no:'969' }, { no:'858' }, { no:'811' }, { no:'85' }]
  const scope = { arrivals:{ later:rows }, $settings:{ favourites:'858, 85' } }
  const favourite = { field:{ ref:'$item.no' }, among:{ ref:'$settings.favourites' } }
  const list = { type:'fitList', source:{ ref:'arrivals.later' }, limit:8, row:{ type:'text', text:'x' } }
  const order = node => entries(node, scope, env).map(entry => entry.row.$item.no)
  assert.deepEqual(order(list), ['969','858','811','85'])
  assert.deepEqual(order({ ...list, pin:[favourite] }), ['858','85','969','811'])
  assert.deepEqual(order({ ...list, filter:[favourite] }), ['858','85'])
  assert.deepEqual(order({ ...list, filter:[{ ...favourite, not:true }] }), ['969','811'])
})

test('a failed command reads in the host words and tone, else as Failed (doc 27, v2 state line)', async () => {
  const { commandFailure } = await import('../src/widgets/failure.ts')
  const refused = (message, tone) => Object.assign(new Error(message), { tone })
  assert.deepEqual(commandFailure(refused('No reply', 'warning')), { message: 'No reply', tone: 'warning' })
  assert.deepEqual(commandFailure(refused('Canceled', 'neutral')), { message: 'Canceled', tone: 'neutral' })
  // A stray error's text never reaches the tile.
  assert.deepEqual(commandFailure(new TypeError('Failed to fetch')), { message: 'Failed', tone: 'danger' })
  assert.deepEqual(commandFailure(refused('No reply', 'loud')), { message: 'Failed', tone: 'danger' })
  assert.deepEqual(commandFailure(refused('  ', 'danger')), { message: 'Failed', tone: 'danger' })
  assert.deepEqual(commandFailure('nope'), { message: 'Failed', tone: 'danger' })
  assert.equal(commandFailure(refused('x'.repeat(40), 'danger')).message, 'x'.repeat(31) + '…')
})

test('a widget hour cycle setting overrides the household clock; auto keeps it (ADR-040, HAK-354)', async () => {
  const { widgetHourCycle } = await import('../src/widgets/model.ts')
  const hourCycle = { kind:'hourCycle', label:'Clock', default:'auto' }
  assert.equal(widgetHourCycle({ settings:{} }, { hourCycle:'h12' }, 'h23'), 'h23')
  assert.equal(widgetHourCycle({ settings:{ hourCycle } }, {}, 'h12'), 'h12')
  assert.equal(widgetHourCycle({ settings:{ hourCycle } }, { hourCycle:'h12' }, 'h23'), 'h12')
  assert.equal(widgetHourCycle({ settings:{ hourCycle } }, { hourCycle:'h23' }, 'h12'), 'h23')
  assert.equal(widgetHourCycle({ settings:{ hourCycle:{ ...hourCycle, default:'h12' } } }, undefined, 'h23'), 'h12')
})

test('a fitted list with days keeps only rows in the next N days, ongoing ones as today (HAK-354)', () => {
  // 16:00 UTC is midnight on Sunday 13 December in Singapore.
  const items = [
    { start:'2026-12-12T23:00:00+08:00', end:'2026-12-13T02:00:00+08:00' },
    { start:'2026-12-13T09:00:00+08:00', end:'2026-12-13T10:00:00+08:00' },
    { start:'2026-12-14', end:'2026-12-15' },
    { start:'2026-12-15T09:00:00+08:00', end:'2026-12-15T10:00:00+08:00' },
    { start:'2026-12-19T09:00:00+08:00', end:'2026-12-19T10:00:00+08:00' },
  ]
  const node = days => ({ source:ref('items'), end:ref('$item.end'), sortBy:ref('$item.start'), days })
  const shown = (days, settings) => entries(node(days), { items, $settings:settings }, env).map(item => item.row.$index)
  assert.deepEqual(shown(1), [0,1])
  assert.deepEqual(shown(3), [0,1,2,3])
  assert.deepEqual(shown(ref('$settings.days'), { days:7 }), [0,1,2,3,4])
  assert.deepEqual(shown(ref('$settings.days'), { days:0 }), [0,1,2,3,4])
  assert.deepEqual(shown(undefined), [0,1,2,3,4])
})

test('rows know what has begun and which one comes next, also under a filter (HAK-705)', () => {
  // Midnight on Sunday 13 December in Singapore.
  const at = (time, day = '13') => `2026-12-${day}T${time}:00+08:00`
  const items = [
    { start:at('23:00','12'), end:at('02:00') }, { start:'2026-12-13', end:'2026-12-14' }, { start:'2026-12-14', end:'2026-12-15' },
    { start:at('09:00'), end:at('10:00') }, { start:at('09:00'), end:at('09:30') }, { start:at('11:00'), end:at('12:00') },
  ]
  const list = { source:ref('items'), end:ref('$item.end'), sortBy:ref('$item.start') }
  const now = { now:new Date(env.now).toISOString() }
  const begun = { field:ref('$item.start'), after:ref('$clock.now'), not:true }
  const next = [{ field:ref('$item.start'), after:ref('$clock.now') }]
  const at0 = { items, $clock:now, $env:env }
  const shown = node => entries(node,at0,env).map(({row}) => row.$index)
  assert.deepEqual(shown({ ...list, filter:[begun] }), [0,1])
  const marks = node => Object.fromEntries(entries(node,at0,env).map(({row}) => [row.$index,row.$list?.marked]))
  // Every row that starts with the first one is marked, and a whole day counts as its midnight.
  assert.deepEqual(marks({ ...list, mark:next }), { 0:false, 1:false, 2:false, 3:true, 4:true, 5:false })
  assert.deepEqual(marks({ ...list, mark:next, filter:[{ field:ref('$list.marked'), equals:true }] }), { 3:true, 4:true })
  // Without an order the list's first match is the one, and a list that marks nothing says nothing.
  assert.deepEqual(marks({ source:ref('items'), mark:next }), { 0:false, 1:false, 2:true, 3:false, 4:false, 5:false })
  assert.equal(marks(list)[3], undefined)
  assert.deepEqual(entries({ ...list, mark:[{ field:ref('$item.start'), before:ref('$item.start') }] },at0,env).map(({row}) => row.$list.marked), Array(6).fill(false))
})

test('a wait in words counts hours and minutes, then days (HAK-693)', () => {
  const until = minutes => formatValue({ format:'duration', direction:'until', value:ref('at') }, { at:new Date(env.now + minutes * 60_000).toISOString() }, { ...env, locale:'en-US' })
  assert.deepEqual([0,45,60,141,1439,1440,3000].map(until), ['0 min','45 min','1 hr','2 hr 21 min','23 hr 59 min','1 day','2 days'])
  assert.equal(formatValue({ format:'duration', direction:'until', value:ref('at') }, {}, env), '—')
  // Counting up reads the same words, and a number is a length in seconds (HAK-707).
  const local = { ...env, locale:'en-US' }
  assert.equal(formatValue({ format:'duration', direction:'since', value:ref('at') }, { at:new Date(env.now - 141 * 60_000).toISOString() }, local), '2 hr 21 min')
  const length = (runs, more) => formatValue({ format:'duration', value:ref('runs'), ...more }, { runs }, local)
  assert.deepEqual([length(8519), length(8519,{ style:'largest' }), length(8519,{ style:'minutes', unit:'min' }), length('8519')], ['2 hr 21 min','2 hr','141 min','—'])
})

test('a report confirms an asked-for number within one device step, anything else exactly (HAK-348)', () => {
  assert.equal(confirms(true,true),true)
  assert.equal(confirms('low','high'),false)
  // A Home Assistant fan with three speeds keeps 40% as 33.33%.
  assert.equal(confirms(33.33,40,33.33),true)
  assert.equal(confirms(66.67,20,33.33),false)
  assert.equal(confirms(41,40),false)
  assert.equal(confirms(41,40,0),false)
  assert.equal(confirms(null,40,1),false)
})
