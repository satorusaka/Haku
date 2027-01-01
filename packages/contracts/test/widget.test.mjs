import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parseManifest, validateManifest, validateSettings, standardRegistry,
  validateListFields, canonicalJson, developmentEnvelope, widgetFootprintCovers,
} from '@haku/contracts/widgets'
import readout from '../../../examples/widgets/readout.ts'
import light from '../../../examples/widgets/light.ts'
import calendar from '../../../examples/widgets/calendar.ts'
import tasks from '../../../examples/widgets/tasks.ts'
import dimmer from '../../../examples/widgets/dimmer.ts'
import lastHeard from '../../../examples/widgets/last-heard.ts'

function withRoot(base,root) {
  return {...base,layouts:[{footprint:'2x1',root}]}
}
function* descendants(node) {
  yield node
  for (const child of node.children ?? []) yield* descendants(child)
  for (const {child} of node.cells ?? []) yield* descendants(child)
}
const ref = ref => ({ref})
const control = light.layouts[1].root
const list = calendar.layouts[1].root

test('checks format and raw JSON before any expansion', () => {
  for (const formatVersion of [2,4,'3']) {
    const [error] = validateManifest({...readout,formatVersion})
    assert.equal(error.code,'WIDGET_FORMAT_UNSUPPORTED')
    assert.equal(error.path,'/formatVersion')
  }
  assert.equal(parseManifest('{"nested":{"a":2,"\\u0061":3}}').diagnostics[0].code,'DUPLICATE_KEY')
  assert.equal(parseManifest('{').diagnostics[0].code,'INVALID_JSON')
  assert.equal(parseManifest(' '.repeat(developmentEnvelope.bytes + 1)).diagnostics[0].code,'COST_LIMIT')
  for (const invalid of [Infinity,NaN,()=>0,undefined]) {
    assert.equal(validateManifest({...readout,title:invalid})[0].code,'INVALID_JSON')
  }
  const cycle = {}
  cycle.self = cycle
  assert.equal(validateManifest(cycle)[0].code,'INVALID_JSON')
  assert.equal(parseManifest('['.repeat(1000)+'0'+']'.repeat(1000)).diagnostics[0].code,'COST_LIMIT')
  assert.deepEqual(parseManifest(canonicalJson({...readout,title:'"}{"a":'})).diagnostics,[])
})

test('closed structure and every variant are checked before rendering', () => {
  assert.equal(validateManifest(withRoot(readout,{type:'carousel'}))[0].code,'UNSUPPORTED_FEATURE')
  // Slots are supported since HAK-260 (doc 29), so a slot without its name is a shape error.
  assert.equal(validateManifest(withRoot(readout,{type:'slot'}))[0].code,'INVALID_SHAPE')
  // Charts are a supported node since HAK-228, so an empty one is a shape error, not an unknown feature.
  assert.equal(validateManifest(withRoot(readout,{type:'chart'}))[0].code,'INVALID_SHAPE')
  for (const bad of [
    {...readout,assets:{remote:'https://example.invalid/icon'}},
    {...readout,layouts:[{...readout.layouts[0],footprint:'0x1'}]},
    {...readout,layouts:[...readout.layouts,...readout.layouts]},
    {...readout,inputs:{'$group':{capability:'sensor.number.v1'}}},
    withRoot(readout,{type:'value',value:{op:'unsupported',args:[]}}),
    withRoot(readout,{type:'icon',name:'url(https://example.invalid/icon)'}),
    withRoot(readout,{type:'text',text:'hello',typography:{family:'author-remote'}}),
    withRoot(readout,{type:'text',text:'hello',style:{script:'example'}}),
  ]) assert.ok(validateManifest(bad).length)
  const ambient = {type:'value',value:ref('sensor.missing')}
  const [issue] = validateManifest({...readout,layouts:[{...readout.layouts[0],ambient}]})
  assert.equal(issue.path,'/layouts/0/ambient/value')
  assert.equal(issue.code,'FIELD_MISSING')
  assert.equal(issue.phase,'semantic')
  assert.equal(issue.footprint,'1x1')
  assert.ok(issue.hint && issue.actual && issue.expected)
})

test('settings, capability fields, registry ownership and lexical scopes', () => {
  for (const pkg of [readout,light,calendar]) assert.deepEqual(validateManifest(pkg),[])
  assert.deepEqual(validateSettings(readout,{digits:0,label:'Kitchen'}),[])
  for (const invalid of [{digits:7},{digits:0.5},{label:false},{other:true}]) {
    assert.equal(validateSettings(readout,invalid)[0].code,'INVALID_SETTING')
  }
  for (const path of ['$control.actual','$group.key','$item.title']) {
    assert.equal(validateManifest(withRoot(calendar,{type:'value',value:ref(path)}))[0].code,'SCOPE_INVALID')
  }
  assert.equal(validateManifest(withRoot(readout,{...list,source:ref('sensor.value')}))[0].code,'LIST_REQUIRED')
  assert.equal(validateManifest(withRoot(calendar,{...list,row:{type:'value',value:ref('$item.title'),format:'number'}}))[0].code,'FIELD_TYPE')
  const registry = {
    'demo.tasks.v1':standardRegistry['calendar.events.v1'],
    'demo.dimmer.v1':standardRegistry['light.power.v1'],
  }
  for (const pkg of [dimmer,tasks]) {
    assert.equal(validateManifest(pkg)[0].code,'UNKNOWN_CAPABILITY')
    assert.deepEqual(validateManifest(pkg,registry),[])
  }
})

test('control content cannot emit commands or override policies', () => {
  for (const [fields,code] of [
    [{style:control},'NESTED_CONTROL'],
    [{style:{type:'text',text:'hello',policy:control.policy}},'UNKNOWN_FIELD'],
    [{arg:'volume'},'ACTION_ARGUMENT'],
    [{step:0.5},'DOMAIN_MISMATCH'],
    [{max:101},'DOMAIN_MISMATCH'],
    [{value:ref('device.isOn')},'FIELD_TYPE'],
  ]) assert.equal(validateManifest(withRoot(light,{...control,...fields}))[0].code,code)
})

test('list expansion charges nested rows at registry and declaration bounds', () => {
  const nested = {...list,limit:40,row:{...list,limit:40}}
  const issue = validateManifest(withRoot(calendar,nested)).find(i => i.code === 'COST_LIMIT')
  assert.equal(issue.phase,'presentation')
  assert.match(issue.path,/root\/row/)
})

test('HAK-170 typed-list consumer rejects event rows without enabling chart nodes', () => {
  const events = standardRegistry['calendar.events.v1'].report.properties.events
  const expected = {at:{type:'instant'},value:{type:'number',unit:'°C'}}
  const errors = validateListFields(events,expected,'/samples')
  assert.deepEqual(errors.map(e=>e.path),['/samples/at','/samples/value'])
  assert.equal(validateListFields(events,{title:{type:'number'}},'/samples')[0].code,'FIELD_TYPE')
  const temperature = {
    type:'array',maxItems:40,
    items:{type:'object',required:['at','value'],properties:{
      at:{type:'string',format:'date-time',maxLength:40},
      value:{type:'number',unit:'°C'},
    }},
  }
  assert.deepEqual(validateListFields(temperature,expected,'/samples'),[])
  temperature.items.properties.value.unit = 'W'
  assert.equal(validateListFields(temperature,expected,'/samples')[0].code,'UNIT_MISMATCH')
  temperature.items.properties.value.nullable = true
  assert.equal(validateListFields(temperature,expected,'/samples')[0].code,'NULL_POLICY_REQUIRED')
  assert.equal(validateListFields(events,{title:{type:'string',choices:['one']}},'/samples')[0].code,'DOMAIN_MISMATCH')
})

test('stepper domains and custom visuals stay inside the control boundary', async () => {
  const {default:pkg} = await import('../../../examples/widgets/climate.ts')
  const {stepDomain} = await import('@haku/contracts/widgets')
  assert.deepEqual(validateManifest(pkg),[])
  const stepper = (footprint,action) => Array.from(descendants(pkg.layouts.find(layout=>widgetFootprintCovers(layout.footprint,footprint)).root))
    .find(node=>node.type==='stepper' && node.action.name===action)
  const split = stepper('4x2','setTarget')
  const modes = stepper('4x4','setFanMode')
  assert.ok(split && modes)
  const domain = stepDomain(split,{min:16,max:30,step:0.5})
  assert.equal(domain.index(null),-1)
  assert.equal(domain.index(22.25),-1)
  assert.equal(domain.at(domain.index(22)+1),22.5)
  assert.equal(domain.at(domain.index(30)+1),undefined)
  assert.equal(stepDomain(split,{min:0,max:10,step:0}),undefined)
  assert.equal(stepDomain(modes,{fanModes:['one','one']}),undefined)
  for (const patch of [{increment:split},{decrement:control},{style:split}]) {
    assert.equal(validateManifest(withRoot(pkg,{...split,...patch}))[0].code,'NESTED_CONTROL')
  }
  assert.equal(validateManifest(withRoot(pkg,{...split,domain:{...split.domain,min:ref('other.min')}}))[0].code,'ACTION_INPUT')
  assert.equal(validateManifest(withRoot(pkg,{...modes,arg:'target'}))[0].code,'ACTION_ARGUMENT')
})

test('proof buttons validate command literals and ranges resolve authoritative limits', async () => {
  const { default:media } = await import('../../../examples/widgets/media.ts')
  const { conditionMatches } = await import('@haku/contracts/widgets')
  assert.deepEqual(validateManifest(media),[])
  const nodes = Array.from(descendants(media.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'4x2')).root))
  const disclosure = nodes.find(node=>node.type==='more')
  assert.deepEqual(disclosure,{type:'more',outset:true})
  // The larger sizes scrub where the player seeks (HAK-312): the bar sends the position, in seconds, as its one argument.
  const bar = Array.from(descendants(media.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'4x4')).root)).find(node=>node.type==='progress' && node.seek)
  assert.deepEqual(bar.seek.action,{input:'player',name:'seek'})
  assert.equal(validateManifest(withRoot(media,{...bar,seek:{...bar.seek,arg:'volume'}}))[0].code,'ACTION_ARGUMENT')
  const play = nodes.find(node=>node.type==='button' && node.action.name==='play')
  assert.ok(play)
  assert.equal(conditionMatches(play.when,{player:{state:'playing'}}),false)
  assert.equal(conditionMatches(play.when,{player:{state:'paused'}}),true)
  assert.ok(validateManifest(withRoot(media,{...play,args:{invalid:true}})).some(d=>d.code==='ACTION_ARGUMENT'))
  assert.ok(validateManifest(withRoot(media,{...play,when:[{field:ref('player.duration'),equals:'playing'}]})).some(d=>d.code==='FIELD_TYPE'))
  const twice = validateManifest(withRoot(media,{type:'row',children:[disclosure,disclosure]}))
  assert.deepEqual(twice.map(d=>[d.code,d.path]),[['MORE_BUDGET','/layouts/0/root/children/1']])
  const { drawer:_, ...plain } = media
  assert.deepEqual(validateManifest(withRoot(plain,disclosure)).map(d=>d.code),['DRAWER_MISSING'])
  const [nested] = validateManifest(withRoot(media,{...play,style:disclosure}))
  assert.equal(nested.code,'NESTED_CONTROL')
  assert.equal(nested.path,'/layouts/0/root/style')
})

test('drawer rows check as the controls they draw, with their own budget (ADR-039)', async () => {
  const { default:climate } = await import('../../../examples/widgets/climate.ts')
  const { widgetDrawerBudgets } = await import('@haku/contracts/widgets')
  assert.deepEqual(validateManifest(climate),[])
  const withDrawer = drawer => validateManifest({...climate,drawer})
  const [power,target] = climate.drawer.sections[0].rows
  const mode = climate.drawer.sections[1].rows[0]
  const swing = climate.drawer.sections[3].rows[0]
  const one = (...rows) => ({sections:[{rows}]})
  // A toggle needs a boolean, a choice a list of the strings its action takes, a stepper numbers from its own input.
  assert.deepEqual(withDrawer(one({...power,value:ref('zone.mode')})).map(d=>[d.code,d.path]),[['FIELD_TYPE','/drawer/sections/0/rows/0/value']])
  assert.deepEqual(withDrawer(one({...mode,options:ref('zone.mode')})).map(d=>[d.code,d.path]),[['LIST_REQUIRED','/drawer/sections/0/rows/0/options']])
  assert.deepEqual(withDrawer(one({...mode,arg:'isOn'})).map(d=>d.code),['ACTION_ARGUMENT'])
  assert.deepEqual(withDrawer(one({...target,domain:{...target.domain,max:ref('other.max')}})).map(d=>[d.code,d.path]),
    [['ACTION_INPUT','/drawer/sections/0/rows/0'],['FIELD_MISSING','/drawer/sections/0/rows/0/domain/max']])
  assert.deepEqual(withDrawer(one(swing,{...swing,rows:[swing.rows[0],{...swing.rows[1],value:ref('zone.swingx')}]})).map(d=>[d.code,d.path]),
    [['FIELD_MISSING','/drawer/sections/0/rows/1/rows/1/value']])
  assert.deepEqual(withDrawer({...one(power),title:ref('zone.isOn')}).map(d=>[d.code,d.path]),[['FIELD_TYPE','/drawer/title']])
  assert.deepEqual(withDrawer(one({...power,when:[{field:ref('zone.mode'),equals:3}]})).map(d=>d.code),['FIELD_TYPE'])
  // Budgets: eight rows, a pair counting two; four sections; 24-character labels.
  assert.deepEqual(withDrawer(one(...Array(7).fill(power),swing)).map(d=>d.code),['INVALID_SHAPE'])
  assert.deepEqual(withDrawer(one(...Array(8).fill(power))),[])
  assert.deepEqual(withDrawer({sections:Array(5).fill({rows:[power]})}).map(d=>d.code),['INVALID_SHAPE'])
  assert.deepEqual(withDrawer(one({...power,label:'x'.repeat(widgetDrawerBudgets.maxLabel+1)})).map(d=>d.code),['INVALID_SHAPE'])
})

test('a condition finds what is due by one of the next days, and what is overdue (HAK-736)', async () => {
  const { conditionMatches } = await import('@haku/contracts/widgets')
  // 1 AM on 13 December in Singapore, still the 12th in UTC.
  const scope = (due,show) => ({ $clock:{now:'2026-12-12T17:00:00.000Z',today:'2026-12-13'}, $env:{timeZone:'Asia/Singapore'}, $settings:{show}, task:{due} })
  const by = (days,due,show) => conditionMatches([{field:ref('task.due'),days}],scope(due,show))
  const dates = ['2026-12-12','2026-12-13T23:00:00+08:00','2026-12-14','2026-12-15T00:30:00+08:00']
  assert.deepEqual([1,2,3].map(days=>dates.map(due=>by(days,due))),[[true,true,false,false],[true,true,true,false],[true,true,true,true]])
  assert.deepEqual([1,0].map(show=>by(ref('$settings.show'),'2026-12-20',show)),[false,true])
  // No date, or one that makes no sense, is by any day.
  assert.deepEqual([null,undefined,'soon'].map(due=>by(1,due)),[true,true,true])
  assert.ok(conditionMatches([{field:ref('task.due'),days:1,not:true},{field:ref('task.due'),days:2}],scope('2026-12-14')))
  const overdue = due => conditionMatches([{field:ref('task.due'),before:ref('$clock.today')}],scope(due))
  assert.deepEqual(['2026-12-12','2026-12-12T23:59:00+08:00','2026-12-13','2026-12-13T00:30:00+08:00'].map(overdue),[true,true,false,false])
  const { default:programme } = await import('../../../examples/widgets/programme.ts')
  const attention = condition => validateManifest({...programme,layouts:[{...programme.layouts[0],attention:[condition]}]}).filter(d=>d.path.includes('/attention')).map(d=>[d.code,d.path])
  assert.deepEqual(attention({field:ref('$sun.setting'),days:2}),[])
  assert.deepEqual(attention({field:ref('$sun.setting'),days:ref('$clock.now')}),[['FIELD_TYPE','/layouts/0/attention/0/days']])
})

test('a condition compares a time with now or another time (HAK-705)', async () => {
  const { conditionMatches } = await import('@haku/contracts/widgets')
  // 1 AM on 13 December in Singapore, still the 12th in UTC.
  const scope = at => ({ $clock:{now:'2026-12-12T17:00:00.000Z'}, $env:{timeZone:'Asia/Singapore'}, sun:{at}, abroad:{at,timeZone:'UTC'} })
  const is = (word,at,alias='sun',not) => conditionMatches([{field:ref(alias+'.at'),[word]:ref('$clock.now'),...(not ? {not:true} : {})}],scope(at))
  assert.deepEqual(['2026-12-13T02:00:00+08:00','2026-12-13T00:30:00+08:00'].map(at=>[is('after',at),is('before',at)]),[[true,false],[false,true]])
  // A whole day is its midnight, in the zone of the report it comes from.
  assert.deepEqual([is('before','2026-12-13'),is('after','2026-12-14'),is('after','2026-12-13','abroad')],[true,true,true])
  // The same instant, or no time at all, is neither.
  for (const at of ['2026-12-12T17:00:00Z',null,'soon']) assert.deepEqual([is('after',at),is('before',at),is('after',at,'sun',true)],[false,false,true])
  const { default:programme } = await import('../../../examples/widgets/programme.ts')
  assert.deepEqual(validateManifest(programme),[])
  const attention = condition => validateManifest({...programme,layouts:[{...programme.layouts[0],attention:[condition]}]}).filter(d=>d.path.includes('/attention')).map(d=>[d.code,d.path])
  assert.deepEqual(attention({field:ref('$clock.now'),after:ref('$sun.setting')}),[])
  assert.deepEqual(attention({field:ref('$clock.now'),after:ref('$clock.minute')}),[['FIELD_TYPE','/layouts/0/attention/0/after']])
  assert.equal(attention({field:ref('$list.marked'),equals:true}).length,1)
})

test('switches light the tile, pick their icon and count a group partly on (HAK-291)', async () => {
  const { conditionMatches } = await import('@haku/contracts/widgets')
  const [{ default:sw }, { default:chip }, { default:lamp }] = await Promise.all(['switch','icon-switch','lamp'].map(name=>import('../../../examples/widgets/'+name+'.ts')))
  for (const pkg of [sw,chip,lamp]) assert.deepEqual(validateManifest(pkg),[])
  // Comparisons read a number against a number or another field; `any` holds when one of its conditions does.
  const on = ref('c.members.on'), total = ref('c.members.total')
  const mixed = [{field:on,above:0},{field:on,below:total}]
  const whole = [{any:[{field:on,above:0,not:true},{field:on,below:total,not:true}]}]
  for (const [members,isMixed] of [[{on:2,total:4},true],[{on:0,total:4},false],[{on:4,total:4},false],[undefined,false]]) {
    assert.equal(conditionMatches(mixed,{c:{members}}),isMixed)
    assert.equal(conditionMatches(whole,{c:{members}}),!isMixed)
  }
  const layout = sw.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'2x2'))
  const check = change => validateManifest({...sw,layouts:[{...layout,...change}]}).map(d=>[d.code,d.path])
  assert.deepEqual(check({lit:{when:[{field:ref('control.isOn'),above:0}]}}),[['FIELD_TYPE','/layouts/0/lit/when/0/field']])
  assert.deepEqual(check({lit:{...layout.lit,mixed:[{field:ref('control.members.on'),below:ref('control.isOn')}]}}),[['FIELD_TYPE','/layouts/0/lit/mixed/0/below']])
  assert.deepEqual(check({lit:{...layout.lit,tint:ref('control.isOn')}}),[['FIELD_TYPE','/layouts/0/lit/tint']])
  assert.deepEqual(check({lit:{...layout.lit,when:[{any:[{field:ref('control.isOn'),equals:1},{field:ref('control.isOn'),equals:true}]}]}}),[['FIELD_TYPE','/layouts/0/lit/when/0/any/0/field']])
  assert.deepEqual(validateSettings(sw,{icon:'mode_fan'}),[])
  assert.deepEqual(validateSettings(sw,{icon:'not-an-icon'}).map(d=>d.code),['INVALID_SETTING'])
  assert.deepEqual(validateManifest({...sw,settings:{...sw.settings,icon:{kind:'icon',label:'Icon',default:'nope'}}}).map(d=>d.code),['INVALID_SHAPE'])
  // A lit chip reads a boolean.
  assert.deepEqual(validateManifest({...chip,layouts:[{footprint:'1x1',root:{type:'disc',lit:ref('control.members'),content:{type:'icon',name:'power'}}}]}).map(d=>[d.code,d.path]),[['FIELD_TYPE','/layouts/0/root/lit']])
})

test('a choice takes one of its input\'s registered strings, named by the device or the author (HAK-294)', async () => {
  const { default:mode } = await import('../../../examples/widgets/segmented-control.ts')
  const { widgetChoiceBudgets } = await import('@haku/contracts/widgets')
  assert.deepEqual(validateManifest(mode),[])
  const node = mode.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'4x1')).root
  const check = (change,extra={}) => validateManifest({...mode,...extra,layouts:[{footprint:'4x1',root:{...node,...change}}]}).map(d=>[d.code,d.path])
  const at = '/layouts/0/root'
  assert.deepEqual(check({value:ref('control.modes')}),[['FIELD_TYPE',at+'/value']])
  assert.deepEqual(check({options:ref('control.mode')}),[['LIST_REQUIRED',at+'/options']])
  assert.deepEqual(check({arg:'other'}),[['ACTION_ARGUMENT',at+'/arg']])
  // The value, options and the device's names all read the input the command goes to.
  const other = {...mode.inputs,other:{capability:'control.mode.v1'}}
  assert.deepEqual(check({options:ref('other.modes')},{inputs:other}),[['ACTION_INPUT',at+'/options']])
  assert.deepEqual(check({reported:{labels:ref('other.labels')}},{inputs:other}),[['ACTION_INPUT',at+'/reported/labels']])
  assert.deepEqual(check({reported:{labels:ref('control.modes')}}),[['FIELD_TYPE',at+'/reported/labels']])
  // `show` is fixed, or a setting that offers only label, icon and both.
  assert.deepEqual(check({show:'icon'}),[])
  const settings = {...mode.settings,show:{...mode.settings.show,options:[...mode.settings.show.options,{value:'large',label:'Large'}]}}
  assert.deepEqual(check({},{settings}),[['DOMAIN_MISMATCH',at+'/show']])
  assert.deepEqual(check({limit:widgetChoiceBudgets.maxOptions+1}).map(([code])=>code),['INVALID_SHAPE'])
  assert.deepEqual(check({labels:{auto:'x'.repeat(widgetChoiceBudgets.maxOptionLabel+1)}}).map(([code])=>code),['INVALID_SHAPE'])
  // Controls never nest: not in a toggle's style.
  const toggle = {type:'toggle',label:'Power',value:ref('control.mode'),action:{input:'control',name:'setMode'},arg:'mode',style:node}
  assert.ok(validateManifest({...mode,layouts:[{footprint:'4x1',root:toggle}]}).some(d=>d.code==='NESTED_CONTROL' && d.path===at+'/style'))
})

test('a toggles row switches one boolean and passes item arguments (ADR-039)', () => {
  const registry = structuredClone(standardRegistry)
  registry['demo.group.v1'] = {
    report:{type:'object',properties:{members:{type:'array',maxItems:64,items:{type:'object',properties:{
      id:{type:'string',maxLength:64},name:{type:'string',maxLength:64},isOn:{type:'boolean'},
    },required:['id','name','isOn']}}},required:['members']},
    actions:{setMember:{args:{type:'object',properties:{member:{type:'string',maxLength:64},isOn:{type:'boolean'}},required:['member','isOn']}}},
  }
  const toggles = {kind:'toggles',label:'Members',items:ref('group.members'),itemLabel:ref('$item.name'),value:ref('$item.isOn'),
    action:{input:'group',name:'setMember'},arg:'isOn',args:{member:ref('$item.id')}}
  const {preview:_,presets:__,...plain} = readout
  const pkg = {...plain,inputs:{group:{capability:'demo.group.v1'}},settings:{},
    layouts:[{footprint:'2x2',root:{type:'more'}}],drawer:{sections:[{rows:[toggles]}]}}
  assert.deepEqual(validateManifest(pkg,registry),[])
  const check = row => validateManifest({...pkg,drawer:{sections:[{rows:[{...toggles,...row}]}]}},registry).map(d=>[d.code,d.path])
  assert.deepEqual(check({args:{}}),[['ACTION_ARGUMENT','/drawer/sections/0/rows/0/arg']])
  assert.deepEqual(check({arg:'member'}),[['ACTION_ARGUMENT','/drawer/sections/0/rows/0/arg']])
  assert.deepEqual(check({args:{member:7}}),[['ACTION_ARGUMENT','/drawer/sections/0/rows/0/args']])
  assert.deepEqual(check({itemLabel:ref('$item.isOn')}),[['FIELD_TYPE','/drawer/sections/0/rows/0/itemLabel']])
  assert.deepEqual(check({value:ref('$item.name')}),[['FIELD_TYPE','/drawer/sections/0/rows/0/value']])
  assert.deepEqual(check({args:{member:ref('$item.gone')}}),[['FIELD_MISSING','/drawer/sections/0/rows/0/args/member']])
  assert.deepEqual(check({items:ref('group.members.id')}),[['FIELD_MISSING','/drawer/sections/0/rows/0/items']])
  assert.deepEqual(check({items:ref('$settings.members')}),[['ACTION_INPUT','/drawer/sections/0/rows/0/items'],['FIELD_MISSING','/drawer/sections/0/rows/0/items']])
})

test('grouped list date and tone expressions are scoped and typed', () => {
  assert.deepEqual(validateManifest(calendar),[])
  const list = calendar.layouts[1].root
  // The line for the rows that don't fit reads what is left, and nothing else does (HAK-706).
  const strips = (field,by='color') => ({type:'repeat',source:ref('$list.rest'),limit:8,distinct:by,item:{type:'strip',index:ref(field)}})
  const line = remainder => validateManifest(withRoot(calendar,{...list,remainder})).map(d=>d.code)
  assert.deepEqual(line({type:'row',children:[strips('$item.color'),{type:'text',role:'label',text:ref('$list.text'),when:[{field:ref('$list.remaining'),above:1}]}]}),[])
  assert.deepEqual(line(strips('$item.title')),['FIELD_TYPE'])
  assert.deepEqual(line(strips('$item.color','location')).length,0)
  assert.deepEqual(line(strips('$item.color','allDay')),['DISTINCT_FIELD'])
  assert.notDeepEqual(validateManifest(withRoot(calendar,{...list,leading:{type:'text',text:ref('$list.text')}})),[])
  assert.equal(validateManifest(withRoot(calendar,{...list,sortBy:ref('$item.calendarIndex')}))[0].code,'FIELD_TYPE')
  assert.equal(validateManifest(withRoot(calendar,{type:'value',format:'day',value:ref('$list.today')}))[0].code,'SCOPE_INVALID')
  assert.equal(validateManifest(withRoot(calendar,{...list,emptyDay:list.empty,leading:undefined}))[0].code,'INVALID_JSON')
  const {leading,...incomplete} = list
  assert.equal(validateManifest(withRoot(calendar,incomplete))[0].code,'GROUP_HEADING')
  assert.equal(validateManifest(withRoot(calendar,{type:'text',text:'bad tone',modifiers:[{op:'tone',index:'violet'}]}))[0].code,'FIELD_TYPE')
  // HAK-371: a calendar colour paints by name, and a string field only when it holds calendar colours.
  assert.deepEqual(validateManifest(withRoot(calendar,{type:'text',text:'blue tone',modifiers:[{op:'tone',index:'blue'}]})),[])
  // A paint can keep its colour in tinted appearance (HAK-439); 'keep' is the only value.
  assert.deepEqual(validateManifest(withRoot(calendar,{type:'text',text:'kept',modifiers:[{op:'tone',index:'blue',tinted:'keep'}]})),[])
  assert.deepEqual(validateManifest(withRoot(calendar,{type:'strip',index:'blue',tinted:'keep'})),[])
  assert.notDeepEqual(validateManifest(withRoot(calendar,{type:'strip',index:'blue',tinted:'key'})),[])
  assert.equal(validateManifest(withRoot(calendar,{...list,row:{type:'strip',index:ref('$item.title')}}))[0].code,'FIELD_TYPE')
})

test('Light declares axes and relative drag in its public artifact', () => {
  assert.deepEqual(validateManifest(light),[])
  const axes = Object.fromEntries(light.layouts.filter(layout=>layout.root.type==='range')
    .map(({footprint,root})=>[footprint,[root.axis,root.drag]]))
  assert.deepEqual(axes,{'1x2, 1x3, 1x4':['vertical','relative'],'2x2':['vertical','relative'],
    '3x1, 4x1, 5x1, 6x1':['horizontal','relative'],'3x2, 4x2, 5x2, 6x2':['horizontal','relative']})
  assert.equal(validateManifest(withRoot(light,{...control,axis:'diagonal'}))[0].code,'INVALID_SHAPE')
  const {tap,...withoutTap} = control
  assert.equal(validateManifest(withRoot(light,withoutTap))[0].code,'ACTION_INPUT')
  assert.equal(validateManifest(withRoot(light,{...control,tapStyle:control}))[0].code,'NESTED_CONTROL')
})


test('a range corner chip is an ordinary button beside the drag surface', async () => {
  const { default: blind } = await import('../../../examples/widgets/blind.ts')
  assert.deepEqual(validateManifest(blind),[])
  const root = blind.layouts[0].root
  assert.equal(root.chip.type,'button')
  const chip = {...root.chip}
  assert.deepEqual(validateManifest(withRoot(blind,{...root,chip:{type:'text',text:'Stop',role:'label'}}))[0]?.path,'/layouts/0/root/chip')
  assert.equal(validateManifest(withRoot(blind,{...root,chip:{...chip,action:{input:'missing',name:'stop'}}}))[0]?.path?.startsWith('/layouts/0/root/chip'),true)
  // A chip is a separate control: a control inside its style is still nested.
  assert.equal(validateManifest(withRoot(blind,{...root,chip:{...chip,style:chip}}))[0]?.code,'NESTED_CONTROL')
})

test('range travel conditions are checked like when conditions', async () => {
  const { default: blind } = await import('../../../examples/widgets/blind.ts')
  const root = blind.layouts[0].root
  assert.equal(root.travel.length,3)
  const [issue] = validateManifest(withRoot(blind,{...root,travel:[{field:ref('cover.speed'),present:true}]}))
  assert.equal(issue?.path,'/layouts/0/root/travel/0/field')
  assert.equal(validateManifest(withRoot(blind,{...root,travel:[{field:ref('cover.state'),equals:3}]}))[0]?.path,'/layouts/0/root/travel/0/field')
})

test('spacing and type guideline: named insets, bleed and backdrop validate; off-guideline values only hint', async () => {
  const { guidelineHints } = await import('@haku/contracts/widgets')
  const sdk = await import('haku-sdk/widgets')
  const { widget, text, value, stack, modify, bleed, scene, rect, caption } = sdk
  const art = scene('fill', [rect(0, 0, 10, 10, 'accent')], { equivalent: 'Art' })
  const good = widget('demo.guide', '1.0.0', 'Guide', [], {
    '2x2': { padding: 'loose', backdrop: art, root: stack({ axis: 'vertical' }, caption('Hall'), value(21, { scale: 'm' }), modify(art, bleed('horizontal'), bleed('bottom'))) },
  })
  assert.deepEqual(validateManifest(good), [])
  assert.deepEqual(guidelineHints(good), [])
  const off = widget('demo.guide', '1.0.0', 'Guide', [], {
    '2x2': { padding: 12, root: stack({ axis: 'vertical' }, text('Hall', 'name', { size: 15 }), modify(text('Edge'), bleed('top'))) },
    '4x2': { padding: 0, root: text('Edge', 'body', { size: 19 }) },
  })
  assert.deepEqual(validateManifest(off), [])
  const hints = guidelineHints(off)
  assert.ok(hints.every(h => h.severity === 'warning' && h.phase === 'presentation'))
  assert.deepEqual(hints.map(h => [h.code, h.footprint, h.actual]), [
    ['GUIDE_INSET', '2x2', '12'], ['GUIDE_TYPE_SIZE', '2x2', '15'], ['GUIDE_TEXT_BLEED', '2x2', 'text'], ['GUIDE_EDGE', '4x2', '0'],
  ])
  assert.match(hints[0].hint, /close to regular \(14\)/)
  assert.match(hints[1].hint, /close to name \(14\)/)
  assert.equal(validateManifest({ ...off, layouts: [{ ...off.layouts[0], padding: 'roomy' }] })[0]?.phase, 'structural')
})

test('type picks a curated family, weight and width by name or number, and numerals', async () => {
  const { widget, text, value, stack } = await import('haku-sdk/widgets')
  const { fontWeight, fontWidth, widgetFontFamilies } = await import('@haku/contracts/widgets')
  const tile = (...nodes) => widget('demo.type', '1.0.0', 'Type', [], { '2x2': { root: stack({ axis: 'vertical' }, ...nodes) } })
  const good = tile(text('Dentist', 'name', { family: 'serif', weight: 'semibold' }), text('Groceries', 'body', { family: 'rounded', weight: 720 }),
    text('12', 'body', { width: 'compressed', numerals: 'tabular' }), value(21, { typography: { family: 'mono', weight: 'light' } }),
    text('Wide', 'body', { width: 151, weight: 1000 }))
  assert.deepEqual(validateManifest(good), [])
  const codes = node => validateManifest(tile(node)).map(d => [d.code, d.path.split('/').slice(-1)[0]])
  assert.deepEqual(codes(text('A', 'body', { family: 'serif', width: 'expanded' })), [['FONT_AXIS', 'width']])
  assert.deepEqual(codes(text('A', 'body', { family: 'mono', weight: 900 })), [['FONT_AXIS', 'weight']])
  assert.deepEqual(codes(value(1, { unit: '°', unitTypography: { family: 'serif', weight: 50 } })), [['FONT_AXIS', 'weight']])
  // Roundness (HAK-285): sans and rounded only, a name or a whole number from 0 to 100.
  assert.deepEqual(codes(text('10', 'body', { family: 'rounded', roundness: 40 })), [])
  assert.deepEqual(codes(text('10', 'body', { roundness: 'soft' })), [])
  assert.deepEqual(codes(text('A', 'body', { family: 'serif', roundness: 40 })), [['FONT_AXIS', 'roundness']])
  assert.deepEqual(codes(value(1, { typography: { family: 'mono', roundness: 'full' } })), [['FONT_AXIS', 'roundness']])
  assert.equal(codes(text('A', 'body', { roundness: 101 }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { roundness: 40.5 }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { roundness: 'square' }))[0]?.[0], 'INVALID_SHAPE')
  // HAK-289: tracking steps, italic and case forms on every family.
  assert.deepEqual(codes(text('10:42', 'body', { family: 'serif', italic: true, caseForms: true, tracking: 'tight' })), [])
  assert.deepEqual(codes(text('DEC', 'caption', { family: 'mono', italic: true, tracking: 'wider' })), [])
  assert.equal(codes(text('A', 'body', { tracking: 'loose' }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { italic: 'yes' }))[0]?.[0], 'INVALID_SHAPE')
  // Named weights always fit: the font draws them at the nearest end of its range.
  assert.deepEqual(codes(text('A', 'body', { family: 'mono', weight: 'black' })), [])
  assert.equal(codes(text('A', 'body', { width: 160 }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { weight: 450.5 }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { numerals: 'oldstyle' }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('A', 'body', { family: 'Comic Sans' }))[0]?.[0], 'INVALID_SHAPE')
  assert.deepEqual([fontWeight('semibold'), fontWeight(720), fontWidth('condensed'), fontWidth(140)], [600, 720, 75, 140])
  // Fraunces has no tabular figures: a serif number that updates gets a hint, a serif title does not.
  const { guidelineHints } = await import('@haku/contracts/widgets')
  const serif = tile(text('Dentist', 'name', { family: 'serif' }), value(21, { typography: { family: 'serif' } }),
    text({ ref: '$settings.title' }, 'body', { family: 'serif', numerals: 'proportional' }))
  assert.deepEqual(guidelineHints({ ...serif, settings: { title: { kind: 'text', default: 'Home', label: 'Title' } } }).map(h => [h.code, h.path]),
    [['GUIDE_SERIF_FIGURES', '/layouts/0/root/children/1/typography/family']])
  assert.deepEqual(Object.fromEntries(Object.entries(widgetFontFamilies).map(([k, v]) => [k, v.face])),
    { sans: 'Google Sans Flex', rounded: 'Google Sans Flex', serif: 'Fraunces', mono: 'Google Sans Code' })
})

test('an overlay can sit beside its node, past the trailing edge (HAK-288)', async () => {
  const { widget, text, modify, overlay } = await import('haku-sdk/widgets')
  const tile = node => widget('demo.overlay', '1.0.0', 'Overlay', [], { '2x2': { root: node } })
  for (const anchor of ['trailingTop', 'trailingBottom'])
    assert.deepEqual(validateManifest(tile(modify(text('3:42'), overlay(text('PM', 'caption'), anchor, 4)))), [])
  assert.equal(validateManifest(tile(modify(text('3:42'), overlay(text('PM', 'caption'), 'leadingTop', 4))))[0]?.code, 'INVALID_SHAPE')
})

test('text and values paint in the key colour or a palette colour (HAK-273)', async () => {
  const { widget, text, value, stack, paint } = await import('haku-sdk/widgets')
  const tile = (...nodes) => widget('demo.paint', '1.0.0', 'Paint', [], { '2x2': { root: stack({ axis: 'vertical' }, ...nodes) } }, {},
    { sage: { light: '#3f7a62', dark: '#619882' } })
  assert.deepEqual(validateManifest(tile(paint(text('Dec'), 'sage'), paint(value(42), 'accent'))), [])
  assert.deepEqual(validateManifest(tile(paint(text('Dec'), 'moss'))).map(d => [d.code, d.path]), [['DEFINITION_MISSING', '/layouts/0/root/children/0/paint']])
  assert.throws(() => paint(stack({ axis: 'vertical' }, text('a')), 'sage'), TypeError)
})

test('an icon standing in for a word takes an ink level or a palette paint (HAK-330)', async () => {
  const { widget, icon, stack, paint, level } = await import('haku-sdk/widgets')
  const tile = (...nodes) => widget('demo.icons', '1.0.0', 'Icons', [], { '2x2': { root: stack({ axis: 'vertical' }, ...nodes) } }, {},
    { sage: { light: '#3f7a62', dark: '#619882' } })
  const loop = icon('repeat', 'Loop', 14)
  assert.deepEqual(validateManifest(tile(level(loop, 'tertiary'), paint(loop, 'sage'), paint(loop, 'accent'))), [])
  assert.deepEqual(parseManifest(JSON.stringify(tile(level(loop, 'tertiary')))).diagnostics, [])
  assert.deepEqual(validateManifest(tile(paint(loop, 'moss'))).map(d => [d.code, d.path]), [['DEFINITION_MISSING', '/layouts/0/root/children/0/paint']])
})

test('the Clock and Date built-ins validate on every layout (HAK-273)', async () => {
  const { guidelineHints } = await import('@haku/contracts/widgets')
  for (const name of ['stacked', 'words', 'day-dial', 'big-date', 'date-page', 'this-week', 'serif-date', 'year']) {
    const { default: widget } = await import(`../../../examples/widgets/${name}.ts`)
    assert.deepEqual(validateManifest(widget), [], name)
    assert.equal(guidelineHints(widget).filter(h => h.severity === 'error').length, 0, name)
    assert.equal(Object.values(widget.settings).filter(s => s.kind === 'background').length, 1, name)
  }
})

test('text and values trim to cap height (HAK-286)', async () => {
  const { widget, text, value, stack } = await import('haku-sdk/widgets')
  const { guidelineHints } = await import('@haku/contracts/widgets')
  const tile = (...nodes) => widget('demo.trim', '1.0.0', 'Trim', [], { '2x2': { root: stack({ axis: 'vertical' }, ...nodes) } })
  const good = tile(value(42, { typography: { trim: 'cap', size: 168, family: 'rounded' } }), text('10', 'body', { trim: 'cap', size: 84 }),
    text('tue', 'caption', { trim: 'cap', transform: 'uppercase' }))
  assert.deepEqual(validateManifest(good), [])
  assert.deepEqual(guidelineHints(good), [])
  const codes = node => validateManifest(tile(node)).map(d => [d.code, d.path.split('/').slice(-1)[0]])
  assert.deepEqual(codes(text('10', 'body', { trim: 'cap', leading: 'relaxed' })), [['TYPE_TRIM', 'leading']])
  assert.equal(codes(text('10', 'body', { trim: 'ascender' }))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(text('10', 'body', { size: 201 }))[0]?.[0], 'INVALID_SHAPE')
  // Lowercase and descenders draw past a trimmed box; bound text can't be known, so only literals get the hint.
  const ink = tile(text('Tuesday', 'body', { trim: 'cap' }), text({ ref: '$settings.title' }, 'body', { trim: 'cap' }))
  assert.deepEqual(guidelineHints({ ...ink, settings: { title: { kind: 'text', default: 'Home', label: 'Title' } } }).map(h => [h.code, h.path]),
    [['GUIDE_TRIM_INK', '/layouts/0/root/children/0/typography/trim']])
})

test('motion is declared by kind: values, icons and text snap or auto; scene marks move', async () => {
  const { snap, glide, line, group, repeat, scene, value, icon, text } = await import('haku-sdk/widgets')
  const ok = root => assert.deepEqual(validateManifest(withRoot(readout,root)),[])
  const fails = (root,code) => assert.equal(validateManifest(withRoot(readout,root))[0]?.code,code)
  ok({type:'value',value:1,transition:'auto'})
  ok(snap(value(1)))
  ok(snap(icon('play_arrow','Play')))
  assert.equal(snap(text('Now','label')).transition,'none')
  assert.throws(() => snap({type:'rule',axis:'horizontal'}),TypeError)
  fails({type:'value',value:1,transition:'roll'},'INVALID_SHAPE')
  fails({type:'rule',axis:'horizontal',transition:'auto'},'UNKNOWN_FIELD')
  const face = scene([100,100],[
    glide(line(10,10,90,90,2,'primary')),
    group([line(50,50,50,10,2,'primary')],{transition:'move',rotate:[30,50,50]}),
    glide(repeat(3,i => line(i,0,i,10,1,'accent'))),
  ],{equivalent:'Face'})
  ok(face)
  assert.equal(face.marks[2].body.transition,'move')
  fails({...face,marks:[{...face.marks[0],transition:'auto'}]},'INVALID_SHAPE')
})

test('$status is a read-only scope for the widget and each declared input (doc 27)', () => {
  for (const path of ['$status.stale','$status.unavailable','$status.inputs.sensor.stale','$status.loading','$status.inputs.sensor.loading']) {
    assert.deepEqual(validateManifest(withRoot(readout,{type:'text',text:'Old data',when:[{field:ref(path),equals:true}]})),[])
  }
  for (const path of ['$status.asOf','$status.inputs.sensor.asOf']) {
    assert.deepEqual(validateManifest(withRoot(readout,{type:'value',format:'time',value:ref(path)})),[])
  }
  for (const path of ['$status.fresh','$status.inputs.other.stale','$status.inputs.sensor','$status.inputs']) {
    assert.equal(validateManifest(withRoot(readout,{type:'value',value:ref(path)}))[0].code,'FIELD_MISSING')
  }
  assert.equal(validateManifest(withRoot(readout,{type:'value',format:'number',value:ref('$status.asOf')}))[0].code,'FIELD_TYPE')
  // A failed command's words and tone, for the whole tile (v2's state line); an input has none.
  assert.deepEqual(validateManifest(withRoot(readout,{type:'text',text:ref('$status.message'),when:[{field:ref('$status.message'),present:true}]})),[])
  assert.deepEqual(validateManifest(withRoot(readout,{type:'text',text:'!',when:[{field:ref('$status.tone'),equals:'danger'}]})),[])
  for (const path of ['$status.inputs.sensor.message','$status.message.text']) {
    assert.equal(validateManifest(withRoot(readout,{type:'text',text:ref(path)}))[0].code,'FIELD_MISSING')
  }
  assert.deepEqual(validateManifest(lastHeard),[])
})

test('redact:false keeps a node as drawn in a loading skeleton, and only false is allowed (doc 30)', () => {
  assert.deepEqual(validateManifest(withRoot(readout,{type:'value',value:ref('sensor.value'),redact:false})),[])
  assert.equal(validateManifest(withRoot(readout,{type:'value',value:ref('sensor.value'),redact:true}))[0].code,'INVALID_SHAPE')
})

test('a capsule is declared per layout, only on one-row or one-column footprints (HAK-270)', () => {
  const root = control
  for (const footprint of ['1x1','2x1','4x1','1x2','1x4','6x1']) {
    assert.deepEqual(validateManifest({...light,layouts:[{footprint,shape:'capsule',root}]}),[],footprint)
  }
  const [error] = validateManifest({...light,layouts:[{footprint:'2x2',shape:'capsule',root}]})
  assert.equal(error.code,'CAPSULE_FOOTPRINT')
  assert.equal(error.path,'/layouts/0/shape')
  assert.deepEqual(validateManifest({...light,layouts:[{footprint:'2x2',shape:'standard',root}]}),[])
  assert.equal(validateManifest({...light,layouts:[{footprint:'2x1',shape:'pill',root}]})[0].phase,'structural')
  // The examples that used to rely on the renderer guessing from the root now say so themselves.
  assert.deepEqual(light.layouts.filter(layout=>layout.shape==='capsule').map(layout=>layout.footprint),['1x1','2x1','1x2, 1x3, 1x4','3x1, 4x1, 5x1, 6x1'])
  assert.equal(dimmer.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'1x1')).shape,'capsule')
})

test('a background setting lets an Owner make the tile bare, and $surface.bare tells the widget (HAK-272)', async () => {
  const { guidelineHints } = await import('@haku/contracts/widgets')
  const background = {kind:'background',label:'Background',default:true}
  const bare = {ref:'$surface.bare'}
  const root = {type:'text',text:'Hi',when:[{field:bare,equals:false}]}
  const manifest = {...readout,settings:{...readout.settings,background},layouts:[{footprint:'2x1',root}]}
  assert.deepEqual(validateManifest(manifest),[])
  assert.deepEqual(validateSettings(manifest,{background:false}),[])
  assert.equal(validateSettings(manifest,{background:'off'})[0].code,'INVALID_SETTING')
  // One switch for the whole surface.
  const [twice] = validateManifest({...manifest,settings:{...manifest.settings,again:background}})
  assert.equal(twice.code,'BACKGROUND_SETTING')
  assert.equal(twice.path,'/settings/again')
  assert.equal(validateManifest({...manifest,settings:{background:{...background,default:'yes'}}})[0].phase,'structural')
  // $surface only offers bare, a boolean.
  assert.equal(validateManifest({...manifest,layouts:[{footprint:'2x1',root:{...root,when:[{field:{ref:'$surface.lit'},equals:true}]}}]})[0].code,'FIELD_MISSING')
  // A backdrop or brand surface still publishes, with a hint that the Owner can hide it.
  const branded = {...manifest,layouts:[{footprint:'2x1',surface:'brand',backdrop:{type:'text',text:'·'},root}]}
  assert.deepEqual(validateManifest(branded),[])
  assert.deepEqual(guidelineHints(branded).filter(h=>h.code==='GUIDE_BARE_HIDDEN').map(h=>h.path),['/layouts/0/backdrop','/layouts/0/surface'])
  assert.deepEqual(guidelineHints({...branded,settings:readout.settings}).filter(h=>h.code==='GUIDE_BARE_HIDDEN'),[])
})

test('a range can paint the warmth scale, and a value takes an ink level (HAK-292)', async () => {
  const { default:warmth } = await import('../../../examples/widgets/warmth.ts')
  const { default:slider } = await import('../../../examples/widgets/slider.ts')
  assert.deepEqual(validateManifest(warmth),[])
  assert.deepEqual(validateManifest(slider),[])
  const range = warmth.layouts[0].root
  assert.equal(range.gradient,'warmth')
  const bad = {...warmth,layouts:[{...warmth.layouts[0],root:{...range,gradient:'cool'}}]}
  assert.deepEqual(validateManifest(bad).map(d=>d.code),['INVALID_SHAPE'])
  const shade = {...warmth,layouts:[{footprint:'4x1',root:{type:'value',value:ref('light.kelvin'),level:'faint'}}]}
  assert.deepEqual(validateManifest(shade).map(d=>d.code),['INVALID_SHAPE'])
})

test('a plain stepper and a press button validate (HAK-293)', async () => {
  const { default:stepperWidget } = await import('../../../examples/widgets/stepper.ts')
  const { default:buttonWidget } = await import('../../../examples/widgets/button.ts')
  assert.deepEqual(validateManifest(stepperWidget),[])
  assert.deepEqual(validateManifest(buttonWidget),[])
  const root = stepperWidget.layouts.find(l=>widgetFootprintCovers(l.footprint,'2x2')).root
  assert.equal(root.plain,true)
  const bad = {...stepperWidget,layouts:[{footprint:'2x2',root:{...root,plain:'yes'}}]}
  assert.deepEqual(validateManifest(bad).map(d=>d.code),['INVALID_SHAPE'])
})

test('concentric corners: clip takes concentric, scenes take the tile clip, literals near it get a hint (HAK-284)', async () => {
  const { guidelineHints } = await import('@haku/contracts/widgets')
  const text = {type:'text',text:'Hi'}
  const clipped = radius => ({...text,modifiers:[{op:'padding',all:6},{op:'clip',radius}]})
  assert.deepEqual(validateManifest({...readout,layouts:[{footprint:'2x2',root:clipped('concentric')}]}),[])
  assert.equal(validateManifest({...readout,layouts:[{footprint:'2x2',root:clipped('round')}]})[0].phase,'structural')
  // At the regular inset the concentric corner is 16 − 14 = 4 (the floor); 5 is close, 12 isn't.
  const hinted = radius => guidelineHints({...readout,layouts:[{footprint:'2x2',root:clipped(radius)}]}).filter(h=>h.code==='GUIDE_CONCENTRIC')
  assert.equal(hinted(5).length,1)
  assert.equal(hinted(12).length,0)
  assert.equal(hinted('concentric').length,0)
  // Tight inset: 16 − 8 = 8.
  assert.equal(guidelineHints({...readout,layouts:[{footprint:'2x2',padding:'tight',root:clipped(9)}]}).filter(h=>h.code==='GUIDE_CONCENTRIC').length,1)
  const weeks = clip => ({type:'scene',size:[140,100],equivalent:'Weeks',marks:[{type:'group',clip,children:[{type:'rect',x:0,y:0,width:19,height:19,fill:'accent'}]}]})
  assert.deepEqual(validateManifest({...readout,layouts:[{footprint:'3x2',root:weeks('tile')}]}),[])
  // tile is reserved and only fits a top-level group that isn't moved.
  const declared = {...weeks('tile'),clips:{tile:{type:'circle',center:[1,1],radius:1}}}
  assert.ok(validateManifest({...readout,layouts:[{footprint:'3x2',root:declared}]}).some(d=>d.code==='RESERVED_CLIP'))
  const nested = {...weeks(undefined),marks:[{type:'group',children:[weeks('tile').marks[0]]}]}
  assert.ok(validateManifest({...readout,layouts:[{footprint:'3x2',root:nested}]}).some(d=>d.code==='INVALID_SHAPE'))
  const turned = {...weeks('tile'),marks:[{...weeks('tile').marks[0],rotate:[10,70,50]}]}
  assert.ok(validateManifest({...readout,layouts:[{footprint:'3x2',root:turned}]}).some(d=>d.code==='INVALID_SHAPE'))
})

test('a value among the words of a text setting: matching and checks (HAK-346)', async () => {
  const { isAmong } = await import('../src/widgets/bindings.ts')
  assert.equal(isAmong('858', '858, 85'), true)
  assert.equal(isAmong('85', '858;85'), true)
  assert.equal(isAmong('8', '858, 85'), false)
  assert.equal(isAmong('NR1', 'nr1 nr2'), true)
  assert.equal(isAmong(85, '858 85'), true)
  assert.equal(isAmong('', ' , '), false)
  assert.equal(isAmong('858', undefined), false)
  const { widget, text, stack, fitList, among, textSetting, setting } = await import('haku-sdk/widgets')
  const settings = { favourites: textSetting('Favourite services', '') }
  const tile = (filter) => widget('demo.among', '1.0.0', 'Among', [{ alias:'arrivals', capability:'demo.list.v1' }], { '2x2': { root: stack({ axis:'vertical' },
    fitList({ ref:'arrivals.items' }, { limit:4, row: item => text(item.no), filter }),
  ) } }, settings)
  const registry = { ...standardRegistry, 'demo.list.v1': { report:{ type:'object', required:['items'], properties:{ items:{ type:'array', maxItems:8, items:{ type:'object', required:['no'], properties:{ no:{ type:'string', maxLength:5 }, live:{ type:'boolean' } } } } } }, actions:{} } }
  assert.deepEqual(validateManifest(tile(item => [among(item.no, setting(settings, 'favourites'))]), registry), [])
  assert.deepEqual(validateManifest(tile(item => [among(item.live, setting(settings, 'favourites'))]), registry).map(d => [d.code, d.path]),
    [['FIELD_TYPE', '/layouts/0/root/children/0/filter/0/field']])
  assert.deepEqual(validateManifest(tile(item => [among(item.no, item.no)]), registry).map(d => d.path), [])
})

test('favourites from a list setting: among a list, pinned in its order, named cards (HAK-388)', async () => {
  const { amongIndex, pinRank, isAmong } = await import('../src/widgets/bindings.ts')
  assert.equal(isAmong('85', ['858', '85']), true)
  assert.equal(isAmong('8', ['858', '85']), false)
  assert.equal(amongIndex('nr2', ['NR1', 'NR2']), 1)
  assert.equal(isAmong('85', []), false)
  const pin = [{ field: { ref: '$item.no' }, among: { ref: '$settings.favourites' } }]
  assert.equal(pinRank(pin, { $item: { no: '85' }, $settings: { favourites: ['858', '85'] } }), 1)
  assert.equal(pinRank(pin, { $item: { no: '1' }, $settings: { favourites: ['858'] } }), Number.MAX_SAFE_INTEGER)
  const { widget, text, stack, fitList, among, listSetting, setting } = await import('haku-sdk/widgets')
  const settings = { favourites: listSetting('Favourites', { ref: 'arrivals.numbers' }, { max: 12, initial: [], cards: ['Favourites', 'Other services'] }) }
  assert.deepEqual(settings.favourites.names, { shown: 'Favourites', hidden: 'Other services' })
  assert.deepEqual(settings.favourites.default, [])
  const tile = widget('demo.favourites', '1.0.0', 'Favourites', [{ alias:'arrivals', capability:'demo.list.v1' }], { '2x2': { root: stack({ axis:'vertical' },
    fitList({ ref:'arrivals.items' }, { limit:4, row: item => text(item.no), pin: item => [among(item.no, setting(settings, 'favourites'))] }),
  ) } }, settings)
  const registry = { ...standardRegistry, 'demo.list.v1': { report:{ type:'object', required:['items', 'numbers'], properties:{
    numbers:{ type:'array', maxItems:12, items:{ type:'string', maxLength:5 } },
    items:{ type:'array', maxItems:8, items:{ type:'object', required:['no'], properties:{ no:{ type:'string', maxLength:5 } } } } } }, actions:{} } }
  assert.deepEqual(validateManifest(tile, registry), [])
})

test('a list that scrolls: fitList overflow scroll is accepted, and nothing else (HAK-347)', async () => {
  const { widget, text, stack, fitList } = await import('haku-sdk/widgets')
  const tile = (overflow) => widget('demo.scroll', '1.0.0', 'Scroll', [{ alias:'arrivals', capability:'demo.list.v1' }], { '2x2': { root: stack({ axis:'vertical' },
    fitList({ ref:'arrivals.items' }, { limit:8, row: item => text(item.no), overflow }),
  ) } }, {})
  const registry = { ...standardRegistry, 'demo.list.v1': { report:{ type:'object', required:['items'], properties:{ items:{ type:'array', maxItems:8, items:{ type:'object', required:['no'], properties:{ no:{ type:'string', maxLength:5 } } } } } }, actions:{} } }
  const scrolling = tile('scroll')
  assert.equal(scrolling.layouts[0].root.children[0].overflow, 'scroll')
  assert.deepEqual(validateManifest(scrolling, registry), [])
  const bad = structuredClone(scrolling); bad.layouts[0].root.children[0].overflow = 'wrap'
  assert.ok(validateManifest(bad, registry).length > 0)
})

test('v2 parity settings: text maxLength, one hourCycle setting, a range meter and a list days window (HAK-354)', () => {
  // Text takes 512 characters unless it declares its own cap, up to 4096, as v2's text settings.
  const note = {kind:'text',label:'Body',default:'Hi'}
  const texts = {...readout,settings:{...readout.settings,body:note}}
  assert.deepEqual(validateSettings(texts,{body:'x'.repeat(512)}),[])
  assert.equal(validateSettings(texts,{body:'x'.repeat(513)})[0].code,'INVALID_SETTING')
  const capped = {...readout,settings:{...readout.settings,body:{...note,maxLength:8}}}
  assert.deepEqual(validateManifest(capped),[])
  assert.equal(validateSettings(capped,{body:'123456789'})[0].code,'INVALID_SETTING')
  assert.equal(validateManifest({...capped,settings:{body:{...note,maxLength:4097}}})[0].phase,'structural')
  assert.equal(validateManifest({...capped,settings:{...readout.settings,body:{...note,default:'x'.repeat(9),maxLength:8}}})[0].code,'INVALID_SETTING')
  // The widget's own clock: household, 24-hour or 12-hour, one per package.
  const hourCycle = {kind:'hourCycle',label:'Clock',default:'auto'}
  const clocked = {...readout,settings:{...readout.settings,hourCycle}}
  assert.deepEqual(validateManifest(clocked),[])
  assert.deepEqual(validateSettings(clocked,{hourCycle:'h12'}),[])
  assert.equal(validateSettings(clocked,{hourCycle:'h11'})[0].code,'INVALID_SETTING')
  assert.equal(validateManifest({...clocked,settings:{...clocked.settings,again:hourCycle}})[0].code,'HOUR_CYCLE_SETTING')
  assert.equal(validateManifest({...clocked,settings:{hourCycle:{...hourCycle,default:'h24'}}})[0].phase,'structural')
  // A range's meter reads a boolean.
  const meter = light.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'2x2')).root
  assert.deepEqual(meter.meter,ref('$settings.showLevelMeter'))
  assert.equal(validateManifest({...light,layouts:[{footprint:'2x2',root:{...meter,meter:ref('$settings.label')}}]})[0].code,'FIELD_TYPE')
  // A list's days window counts from its sort or group key and reads an integer.
  const agenda = calendar.layouts.find(layout=>widgetFootprintCovers(layout.footprint,'4x4')).root
  assert.deepEqual(agenda.days,ref('$settings.days'))
  assert.deepEqual(validateManifest({...calendar,layouts:[{footprint:'4x4',root:{...agenda,days:3}}]}),[])
  assert.equal(validateManifest({...calendar,layouts:[{footprint:'4x4',root:{...agenda,days:32}}]})[0].phase,'structural')
  assert.equal(validateManifest({...calendar,layouts:[{footprint:'4x4',root:{...agenda,days:ref('$settings.label')}}]})[0].code,'FIELD_TYPE')
  const { sortBy: _s, groupBy: _g, heading: _h, emptyDay: _e, ...unsorted } = agenda
  assert.equal(validateManifest({...calendar,layouts:[{footprint:'4x4',root:{...unsorted,days:3}}]})[0].code,'LIST_DAYS')
})

test('scaleToFill grows a node into its stack, outermost and once per branch (doc 36)', async () => {
  const { widget, value, stack, modify, padding, scaleToFill } = await import('haku-sdk/widgets')
  const tile = root => widget('demo.fill', '1.0.0', 'Fill', [], { '2x2': { root } })
  const digits = value(42, { typography: { size: 40, trim: 'cap' } })
  const codes = root => validateManifest(tile(root)).map(d => [d.code, d.path])
  assert.deepEqual(codes(stack({ axis: 'horizontal', fill: true }, modify(digits, padding(4), scaleToFill({ max: 3, align: 'start', vertical: 'end' })))), [])
  assert.deepEqual(codes(stack({ axis: 'horizontal' }, modify(digits, scaleToFill(), padding(4)))),
    [['SCALE_TO_FILL', '/layouts/0/root/children/0/modifiers/0']])
  assert.deepEqual(codes(modify(stack({ axis: 'vertical' }, modify(digits, scaleToFill())), scaleToFill())),
    [['SCALE_TO_FILL', '/layouts/0/root/children/0/modifiers/0']])
  assert.equal(codes(modify(digits, scaleToFill({ min: 3, max: 2 })))[0]?.[0], 'INVALID_SHAPE')
  assert.equal(codes(modify(digits, scaleToFill({ max: 9 })))[0]?.[0], 'INVALID_SHAPE')
})

test('range layouts cover every size between their corners, and no two layouts share a size (doc 36)', async () => {
  const { widget, text, capsule } = await import('haku-sdk/widgets')
  const { widgetLayoutFor, widgetFootprintCovers, widgetFootprintCorners, widgetFootprintLabel, previewData } = await import('@haku/contracts/widgets')
  const face = label => text(label, 'body')
  const good = widget('demo.range', '1.0.0', 'Range', [], { '2x2': face('small'), '3x2..8x3': face('list'), '3x4..8x10': face('groups'),
    '3x1..6x1': capsule(face('capsule')) })
  assert.deepEqual(validateManifest(good), [])
  const pick = footprint => widgetLayoutFor(good.layouts, footprint)?.root.text
  assert.deepEqual(['2x2', '3x2', '5x3', '8x3', '7x9', '8x10', '4x1', '9x3', '2x3'].map(pick),
    ['small', 'list', 'list', 'list', 'groups', 'groups', 'capsule', undefined, undefined])
  assert.equal(widgetFootprintCovers('4x4..6x8', '5x7'), true)
  assert.equal(widgetFootprintCovers('4x4..6x8', '7x7'), false)
  assert.deepEqual(widgetFootprintCorners('3x2..8x3'), ['3x2', '8x2', '3x3', '8x3'])
  assert.deepEqual(widgetFootprintCorners('3x1..6x1'), ['3x1', '6x1'])
  assert.equal(widgetFootprintLabel('4x4..6x8'), '4×4 to 6×8')
  const codes = layouts => validateManifest(widget('demo.range', '1.0.0', 'Range', [], layouts)).map(d => [d.code, d.path])
  // An exact size inside a range overlaps it, and so do two ranges that share a size, whatever their order.
  assert.deepEqual(codes({ '4x4..6x8': face('a'), '5x5': face('b') }), [['FOOTPRINT_OVERLAP', '/layouts/1/footprint']])
  assert.deepEqual(codes({ '2x2..4x4': face('a'), '4x3..6x6': face('b') }), [['FOOTPRINT_OVERLAP', '/layouts/1/footprint']])
  assert.deepEqual(codes({ '2x2..3x3': face('a'), '4x2..6x3': face('b') }), [])
  for (const key of ['6x8..4x4', '4x4..4x4', '4x4..41x8', '4x4-6x8'])
    assert.equal(codes({ [key]: face('a') })[0]?.[0], 'INVALID_SHAPE', key)
  assert.deepEqual(codes({ '3x2..6x2': capsule(face('a')) }), [['CAPSULE_FOOTPRINT', '/layouts/0/shape']])
  // A preview sample keyed by the range serves every size in it; a size's own sample wins.
  const sampled = { ...good, preview: { settings: {}, reports: {}, footprints: { '3x2..8x3': { settings: {} }, '5x3': { settings: {} } } } }
  assert.deepEqual(validateManifest(sampled), [])
  assert.ok(previewData(sampled, '4x2', standardRegistry))
})

test('a list layout covers only the sizes it names (HAK-814)', async () => {
  const { widget, text, capsule } = await import('haku-sdk/widgets')
  const { widgetLayoutFor, widgetFootprintCorners, widgetFootprintLabel, widgetFootprintSizes, widgetFootprintWithin, placedGrants, previewData } = await import('@haku/contracts/widgets')
  const face = label => text(label, 'body')
  const made = layouts => widget('demo.list', '1.0.0', 'List', [], layouts)
  const good = made({ '2x2': face('small'), '2x3, 3x4': face('tall'), '4x2, 6x3, 8x3..9x4': face('wide'), '3x1, 1x3': capsule(face('capsule')) })
  assert.deepEqual(validateManifest(good), [])
  assert.equal(good.layouts.length, 4)
  const pick = footprint => widgetLayoutFor(good.layouts, footprint)?.root.text
  assert.deepEqual(['2x2', '2x3', '3x4', '4x2', '6x3', '9x3', '1x3', '3x3', '6x2', '8x2', '5x3'].map(pick),
    ['small', 'tall', 'tall', 'wide', 'wide', 'wide', 'capsule', undefined, undefined, undefined, undefined])
  assert.deepEqual(widgetFootprintCorners('4x2, 6x3, 8x3..9x4'), ['4x2', '6x3', '8x3', '9x3', '8x4', '9x4'])
  assert.equal(widgetFootprintLabel('4x2, 8x3..9x4'), '4×2, 8×3 to 9×4')
  assert.deepEqual(widgetFootprintSizes('2x3, 3x4..4x4'), [{ cols: 2, rows: 3 }, { cols: 3, rows: 4 }, { cols: 4, rows: 4 }])
  assert.deepEqual(widgetFootprintSizes('page'), [])
  const codes = layouts => validateManifest(made(layouts)).map(d => [d.code, d.path])
  assert.deepEqual(codes({ '4x2, 6x3': face('a'), '6x3': face('b') }), [['FOOTPRINT_OVERLAP', '/layouts/1/footprint']])
  assert.deepEqual(codes({ '4x2, 6x3': face('a'), '5x2..5x4, 7x3': face('b') }), [])
  assert.deepEqual(codes({ '3x1, 3x2': capsule(face('a')) }), [['CAPSULE_FOOTPRINT', '/layouts/0/shape']])
  for (const key of ['4x2,6x3', '4x2, ', '4x2, page', '4x2, 4x2', '4x2, 4x2..6x3', '4x2, 6x3..5x3'])
    assert.equal(codes({ [key]: face('a') })[0]?.[0], 'INVALID_SHAPE', key)
  // A preview sample may be keyed by the whole list or by one of its sizes.
  const sampled = { ...good, preview: { settings: {}, reports: {}, footprints: { '4x2, 6x3, 8x3..9x4': { settings: {} }, '3x4': { settings: {} } } } }
  assert.deepEqual(validateManifest(sampled), [])
  assert.ok(previewData(sampled, '6x3', standardRegistry))
  // A size that went shrinks to the largest left inside it.
  const year = ['2x2', '2x3, 3x4', '4x2, 6x3, 8x3', 'page']
  const within = (cols, rows) => { const at = widgetFootprintWithin(year, { cols, rows }); return at && `${at.cols}x${at.rows}` }
  assert.deepEqual([[3, 3], [6, 2], [8, 2], [8, 4], [3, 6], [4, 4], [1, 1]].map(size => within(...size)), ['2x3', '4x2', '4x2', '8x3', '3x4', '3x4', undefined])
  assert.deepEqual(placedGrants(good, ['5x3'], standardRegistry), {})
})
