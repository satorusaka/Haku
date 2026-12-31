import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  angularSlices, canonicalJson, evaluateSceneNumber, measureSceneCost, parseManifest, readSceneDots, sceneDevelopmentEnvelope, validateManifest,
} from '@haku/contracts/widgets'

const ref = ref => ({ref})
const op = (op, ...args) => ({op,args})
const line = {type:'line',from:[50,5],to:[50,9],stroke:1,paint:'accent'}
const watch = {
  type:'scene',
  size:[100,100],
  equivalent:ref('$clock.shortTime'),
  cadence:'minute',
  marks:[
    {type:'repeat',count:60,body:{type:'group',rotate:[op('mul',ref('$index'),6),50,50],children:[line]}},
    ...['hourAngle','minuteAngle'].map(name => ({
      type:'group',rotate:[ref('$clock.'+name),50,50],children:[{...line,from:[50,50],paint:'primary'}],
    })),
  ],
}
const manifest = root => ({
  formatVersion:1,kind:'widget',key:'test.scene',release:'1.0.0',title:'Scene',inputs:{},settings:{},
  layouts:[{footprint:'4x4',root}],
})
const rootPath = '/layouts/0/root'
const oneMark = mark => ({...watch,marks:[mark]})

test('watch round-trips through the same deterministic wire validation', () => {
  const first = canonicalJson(manifest(watch))
  assert.deepEqual(validateManifest(manifest(watch)),[])
  const parsed = parseManifest(first)
  assert.deepEqual(parsed.diagnostics,[])
  assert.equal(canonicalJson(parsed.manifest),first)
})

test('scene validation reports stable paths for invalid geometry and expressions', () => {
  const cases = [
    [{...watch,size:[0,100]},'/size/0','INVALID_SHAPE'],
    [{...watch,cadence:'second'},'/cadence','INVALID_SHAPE'],
    [oneMark({...line,stroke:Infinity}),'/marks/0/stroke','INVALID_JSON'],
    [oneMark({...line,stroke:op('div',ref('$clock.hourAngle'),0)}),'/marks/0/stroke/args/1','EXPRESSION_DOMAIN'],
    [oneMark({...line,stroke:op('mapClamp',ref('$clock.hourAngle'),20,10,0,10)}),'/marks/0/stroke/args/2','EXPRESSION_DOMAIN'],
    [oneMark({...line,stroke:op('sub',3,3)}),'/marks/0/stroke','DOMAIN_MISMATCH'],
    [oneMark({...line,stroke:ref('$clock.shortTime')}),'/marks/0/stroke','FIELD_TYPE'],
    [oneMark({...line,stroke:ref('$clock.secondAngle')}),'/marks/0/stroke','SCOPE_INVALID'],
    [oneMark({...line,stroke:ref('$index')}),'/marks/0/stroke','SCOPE_INVALID'],
    [oneMark({type:'repeat',count:2,body:{...line,stroke:ref('$index.extra')}}),'/marks/0/body/stroke','FIELD_MISSING'],
    [oneMark({type:'path',commands:[['M',0],['Z']],fill:'accent'}),'/marks/0/commands/0','INVALID_SHAPE'],
    [oneMark({type:'path',commands:[['L',0,0],['Z']],fill:'accent'}),'/marks/0/commands/0','INVALID_PATH'],
    [oneMark({type:'arc',center:[50,50],radius:40,start:0,sweep:-361,stroke:2,paint:'accent'}),'/marks/0/sweep','DOMAIN_MISMATCH'],
    [oneMark({...line,paint:'url(https://example.invalid)'}),'/marks/0/paint','INVALID_SHAPE'],
  ]
  for (const [scene,path,code] of cases) {
    const input = manifest(scene)
    const diagnostic = validateManifest(input)[0]
    assert.equal(diagnostic?.code,code,JSON.stringify(scene))
    assert.equal(diagnostic?.path,rootPath+path)
    if (code !== 'INVALID_JSON') {
      assert.equal(diagnostic?.footprint,'4x4')
      assert.deepEqual(parseManifest(canonicalJson(input)).diagnostics,validateManifest(input))
    }
  }
})

test('text, values and conditions read the host clock; hand angles stay in scenes (HAK-287)', () => {
  const text = {type:'text',text:ref('$clock.shortTime')}
  const root = {type:'column',children:[watch,text]}
  assert.deepEqual(parseManifest(canonicalJson(manifest(root))).diagnostics,[])
  for (const reads of [
    {type:'value',value:ref('$clock.minutes')},
    {type:'value',value:ref('$clock.year')},
    {...text,text:ref('$clock.monthLong')},
    {...text,text:ref('$clock.day')},
    {...text,text:ref('$clock.dayPeriod'),when:[{field:ref('$clock.h12'),equals:true}]},
  ]) assert.deepEqual(validateManifest(manifest(reads)),[])
  assert.equal(validateManifest(manifest({...text,text:ref('$clock.hourAngle')}))[0].code,'SCOPE_INVALID')
  assert.equal(validateManifest(manifest({...text,text:ref('$clock.monthName')}))[0].code,'FIELD_MISSING')
  assert.equal(validateManifest(manifest({...text,text:ref('$clock.pm')}))[0].code,'FIELD_TYPE')
})

test('the week, words and minute fields read anywhere; week days read by position or as a list (HAK-302)', () => {
  const text = {type:'text',text:ref('$clock.words')}
  for (const reads of [
    text,
    {...text,text:ref('$clock.dateWords')},
    {...text,text:ref('$clock.wordsSentence'),typography:{family:'serif',lines:4}},
    {...text,text:ref('$clock.week.0.weekday')},
    {...text,text:ref('$clock.week.6.day')},
    {...text,text:ref('$clock.week.3.narrow'),when:[{field:ref('$clock.week.3.today'),equals:true}]},
    {type:'value',value:ref('$clock.minuteOfDay')},
    {type:'value',value:ref('$clock.minute')},
    {type:'value',value:ref('$clock.daysInMonth')},
    {type:'value',value:ref('$clock.weekNumber')},
    {type:'fitList',source:ref('$clock.week'),limit:7,row:{type:'row',children:[
      {type:'text',text:ref('$item.weekdayLong')},{type:'value',value:ref('$item.day'),when:[{field:ref('$item.weekend'),equals:false}]}]}},
  ]) assert.deepEqual(validateManifest(manifest(reads)),[],JSON.stringify(reads))
  for (const missing of ['$clock.week.7.day','$clock.week.0.hour','$clock.week.day','$clock.minutes.0','$clock.week'])
    assert.equal(validateManifest(manifest({...text,text:ref(missing)}))[0]?.code,missing === '$clock.week' ? 'FIELD_TYPE' : 'FIELD_MISSING',missing)
  assert.equal(validateManifest(manifest({...text,text:ref('$clock.week.10.day')}))[0]?.code,'FIELD_MISSING')
  assert.equal(validateManifest(manifest({...text,text:ref('$clock.week.100.day')}))[0]?.code,'INVALID_SHAPE')
  assert.equal(validateManifest(manifest({...text,typography:{lines:9}}))[0]?.code,'INVALID_SHAPE')
})

test('widgets read today’s sun as hours, daylight and the wait for the next sunrise or sunset (HAK-302)', () => {
  for (const reads of [
    {type:'value',value:ref('$sun.riseHour')},
    {type:'value',value:ref('$sun.minutesToNext')},
    {type:'text',text:ref('$sun.untilNext'),when:[{field:ref('$sun.daylight'),equals:true}]},
    {type:'value',value:ref('$sun.setting'),format:'time'},
    oneMark({...line,from:[op('mul',ref('$sun.setHour'),4),50],to:[op('mul',ref('$clock.minuteOfDay'),0.06),50]}),
  ]) assert.deepEqual(validateManifest(manifest(reads)),[],JSON.stringify(reads))
  assert.equal(validateManifest(manifest({type:'value',value:ref('$sun.noon')}))[0]?.code,'FIELD_MISSING')
})

test('scene paint and clip definitions are local and closed', () => {
  const scene = oneMark({type:'group',clip:'dial',children:[{...line,paint:'shine'}]})
  scene.clips = {dial:{type:'circle',center:[50,50],radius:40}}
  scene.paints = {shine:{type:'radial',center:[50,50],radius:40,stops:[[0,'accent'],[1,'caseColor',0.2]]}}
  const input = {...manifest(scene),palette:{caseColor:{light:'#000000',dark:'#FFFFFF',tinted:'key'}}}
  assert.deepEqual(validateManifest(input),[])
  const produce = changes => validateManifest({...input,layouts:[{footprint:'4x4',root:{...scene,...changes}}]})[0]
  assert.equal(produce({clips:{}})?.path,rootPath+'/marks/0/clip')
  assert.equal(produce({paints:{}})?.path,rootPath+'/marks/0/children/0/paint')
  assert.equal(produce({clips:{dial:{type:'path',commands:[['M',0,0],['L',2,0]]}}})?.code,'INVALID_PATH')
  const cyclic = {...scene.paints.shine,stops:[[0,'b'],[1,'accent']]}
  const indirect = {...scene.paints.shine,stops:[[0,'shine'],[1,'accent']]}
  assert.equal(produce({paints:{shine:cyclic,b:indirect}})?.code,'INVALID_PAINT')
  assert.equal(produce({paints:{...scene.paints,primary:scene.paints.shine}})?.code,'RESERVED_PAINT')
})

test('repeats and scene copies consume independent variant budgets before expansion', () => {
  const {repeat} = sceneDevelopmentEnvelope
  const repeated = body => ({type:'repeat',count:repeat,body})
  const oversize = validateManifest(manifest(oneMark({...repeated(line),count:repeat+1})))[0]
  assert.equal(oversize.code,'COST_LIMIT')
  assert.equal(oversize.path,rootPath+'/marks/0/count')

  const root = oneMark(repeated(repeated(line)))
  const [issue] = validateManifest(manifest(root))
  assert.equal(issue.code,'COST_LIMIT')
  assert.equal(issue.phase,'presentation')
  assert.equal(issue.path,rootPath+'/marks/0/body/body')

  const densePath = {type:'path',fill:'primary',commands:[['M',0,0],...Array.from({length:50},(_,i)=>['L',i,i])]}
  const [segments] = validateManifest(manifest(oneMark(repeated(densePath))))
  assert.equal(segments.path,rootPath+'/marks/0/body/commands')
  assert.match(segments.expected,/expandedSegments/)

  const packed = {...watch,marks:[repeated(line),repeated(line)]}
  const layouts = [{footprint:'4x4',root:packed,ambient:packed}]
  assert.deepEqual(validateManifest({...manifest(packed),layouts}),[])
  const overlap = validateManifest(manifest({type:'row',children:[packed,packed]}))[0]
  assert.equal(overlap.path,rootPath+'/children/1/marks/1/body')
  assert.match(overlap.expected,/expandedMarks/)
})

test('expression evaluator handles typed scope, guarding and unavailable values', () => {
  const read = key => ({temperature:23,zero:0,on:true})[key]
  assert.equal(evaluateSceneNumber(op('mapClamp',ref('temperature'),16,30,270,0),read),135)
  assert.equal(evaluateSceneNumber(op('select',op('gte',ref('temperature'),22),1,0),read),1)
  assert.equal(evaluateSceneNumber(op('select',ref('on'),1,0),read),1)
  assert.equal(evaluateSceneNumber(op('coalesce',ref('absent'),ref('zero')),read),0)
  assert.equal(evaluateSceneNumber(op('div',1,ref('zero')),read),undefined)
  assert.equal(evaluateSceneNumber(op('mul',ref('absent'),2),read),undefined)
  assert.equal(evaluateSceneNumber(op('mapClamp',1,-Number.MAX_VALUE,Number.MAX_VALUE,0,1),read),undefined)
})

test('fill scenes take the space they receive and read their resolved size', () => {
  const height = ref('$scene.height'), width = ref('$scene.width')
  const fill = {...watch, size:'fill', cadence:undefined, equivalent:'Slats', marks:[
    {type:'rect',x:0,y:op('sub',height,1),width,height:1,fill:'accent'},
    {type:'line',from:[0,op('mul',height,.5)],to:[width,op('mul',height,.5)],stroke:1,paint:'accent'},
  ]}
  delete fill.cadence
  assert.deepEqual(validateManifest(manifest(fill)),[])
  // Fixed scenes can read their logical size too.
  assert.deepEqual(validateManifest(manifest(oneMark({...line,to:[50,op('sub',height,9)]}))),[])
  const produce = changes => validateManifest(manifest({...fill,...changes}))[0]
  assert.equal(produce({size:'stretch'})?.code,'INVALID_SHAPE')
  assert.equal(produce({size:[0,10]})?.code,'INVALID_SHAPE')
  const unknown = produce({marks:[{...line,to:[50,ref('$scene.depth')]}]})
  assert.equal(unknown?.code,'FIELD_MISSING')
  assert.equal(unknown?.path,rootPath+'/marks/0/to/1')
})

test('expression repeat counts are bounded by a literal max and charged at it', () => {
  const pitch = {type:'repeat',count:op('div',ref('$scene.height'),8),max:60,body:{type:'rect',x:0,y:op('mul',ref('$index'),8),width:ref('$scene.width'),height:6,fill:'accent'}}
  const fill = {...watch,size:'fill',equivalent:'Slats',marks:[pitch]}
  delete fill.cadence
  assert.deepEqual(validateManifest(manifest(fill)),[])
  const produce = mark => validateManifest(manifest({...fill,marks:[mark]}))[0]
  const {max:_,...unbounded} = pitch
  assert.deepEqual([produce(unbounded)?.code,produce(unbounded)?.path],['INVALID_SHAPE',rootPath+'/marks/0/max'])
  assert.equal(produce({...pitch,count:4,max:8})?.code,'INVALID_SHAPE')
  assert.equal(produce({...pitch,count:0.5})?.code,'INVALID_SHAPE')
  assert.equal(produce({...pitch,max:sceneDevelopmentEnvelope.repeat+1})?.path,rootPath+'/marks/0/max')
  // Cost uses the maximum: max × nested body work exceeds the mark budget even if the size would draw few.
  const nested = {...pitch,max:sceneDevelopmentEnvelope.repeat,body:{type:'repeat',count:sceneDevelopmentEnvelope.repeat,body:pitch.body}}
  assert.equal(produce(nested)?.code,'COST_LIMIT')
  assert.equal(produce({...pitch,count:op('div',ref('$scene.depth'),8)})?.code,'FIELD_MISSING')
})

test('clock hands sweep only on their own clock angle, and seconds only sweep', () => {
  const hand = (unit, angle = ref(`$clock.${unit}Angle`), extra = {}) =>
    ({type:'group',sweep:unit,rotate:[angle,50,50],children:[{...line,from:[50,50],paint:'primary'}],...extra})
  const check = mark => validateManifest(manifest(oneMark(mark)))
  for (const unit of ['hour','minute','second']) assert.deepEqual(check(hand(unit)),[],unit)
  const produce = mark => { const [first] = check(mark); return [first?.code,first?.path] }
  assert.deepEqual(produce(hand('minute',ref('$clock.hourAngle'))),['INVALID_TRANSFORM',rootPath+'/marks/0/rotate/0'])
  assert.deepEqual(produce(hand('second',op('add',ref('$clock.secondAngle'),1))),['INVALID_TRANSFORM',rootPath+'/marks/0/rotate/0'])
  assert.deepEqual(produce({type:'group',sweep:'hour',children:[line]}),['INVALID_TRANSFORM',rootPath+'/marks/0/sweep'])
  const { rotate, ...unpivoted } = hand('hour')
  assert.equal(produce({...unpivoted,transforms:[['rotate',rotate[0],50,50]]})[0],'INVALID_TRANSFORM')
  // The second angle outside a second sweep would need a re-render every second.
  assert.deepEqual(produce({type:'group',rotate:[ref('$clock.secondAngle'),50,50],children:[line]}),['SCOPE_INVALID',rootPath+'/marks/0/rotate/0'])
  assert.equal(produce({...hand('second'),sweep:'day'})[0],'INVALID_SHAPE')
})

test('dashed strokes and level paints validate', () => {
  const dashed = {...line,paint:'level',dash:[4,op('mul',2,ref('$scene.width'))]}
  assert.deepEqual(validateManifest(manifest(oneMark(dashed))),[])
  assert.deepEqual(validateManifest(manifest(oneMark({type:'rect',x:0,y:0,width:10,height:10,fill:'levelStrong'}))),[])
  const produce = mark => validateManifest(manifest(oneMark(mark)))[0]
  assert.equal(produce({...dashed,dash:[]})?.code,'INVALID_SHAPE')
  assert.equal(produce({...dashed,dash:[1,2,3,4,5,6,7,8,9]})?.code,'INVALID_SHAPE')
  assert.deepEqual([produce({...dashed,dash:[-1]})?.code,produce({...dashed,dash:[-1]})?.path],['DOMAIN_MISMATCH',rootPath+'/marks/0/dash/0'])
  assert.equal(produce({type:'rect',x:0,y:0,width:10,height:10,fill:'accent',dash:[2]})?.code,'UNKNOWN_FIELD')
  assert.equal(produce({type:'path',commands:[['M',0,0],['L',5,5]],fill:'accent',dash:[2]})?.code,'INVALID_PAINT')
})

test('scene text takes literals, bound fields and number expressions, and is charged as eight segments', () => {
  const text = (extra = {}) => ({type:'text',at:[50,20],text:'12',size:10,paint:'primary',...extra})
  const numerals = {type:'repeat',count:12,body:text({text:op('add',ref('$index'),1),
    at:[op('add',50,op('mul',38,op('sinDeg',op('mul',op('add',ref('$index'),1),30)))),op('sub',50,op('mul',38,op('cosDeg',op('mul',op('add',ref('$index'),1),30))))],
    weight:'medium',digits:0})}
  assert.deepEqual(validateManifest(manifest({...watch,marks:[...watch.marks,numerals]})),[])
  assert.deepEqual(validateManifest(manifest(oneMark(text({text:ref('$clock.shortTime'),anchor:'start',weight:'light'})))),[])
  const code = (mark, at) => validateManifest(manifest(oneMark(mark))).find(d => d.path === rootPath+'/marks/0'+at)?.code
  assert.equal(code(text({text:''}), '/text'), 'INVALID_SHAPE')
  assert.equal(code(text({text:'x'.repeat(33)}), '/text'), 'INVALID_SHAPE')
  assert.equal(code(text({size:0}), '/size'), 'DOMAIN_MISMATCH')
  assert.equal(code(text({digits:2}), '/digits'), 'INVALID_SHAPE')
  // HAK-490: a number takes a suffix and bound decimals; literal text takes neither.
  assert.equal(code(text({suffix:'°'}), '/suffix'), 'INVALID_SHAPE')
  assert.deepEqual(validateManifest(manifest(oneMark(text({text:op('add',1,2),suffix:'°',digits:ref('$clock.hour')})))).map(d => d.code), [])
  assert.equal(code(text({text:op('add',1,2),digits:ref('$clock.shortTime')}), '/digits'), 'FIELD_TYPE')
  assert.equal(code(text({weight:'extra'}), '/weight'), 'INVALID_SHAPE')
  assert.equal(code(text({text:ref('$index')}), '/text'), 'SCOPE_INVALID')
  assert.equal(code(text({paint:'nope'}), '/paint'), 'DEFINITION_MISSING')
  // Eight segments each: twelve numerals cost 96.
  const cost = validateManifest(manifest({...watch,marks:[{type:'repeat',count:sceneDevelopmentEnvelope.expandedSegments,body:text()}]}))
  assert.equal(cost[0]?.code,'COST_LIMIT')
})

test('scene text picks a family, weight, width and case, groups cast a soft shadow, and the clock binds a weekday and day', () => {
  const text = (extra = {}) => ({type:'text',at:[50,20],text:'12',size:10,paint:'primary',...extra})
  const hand = {type:'group',rotate:[ref('$clock.minuteAngle'),50,50],sweep:'minute',shadow:'soft',children:[{...line,from:[50,50]}]}
  assert.deepEqual(validateManifest(manifest(oneMark(text({weight:'heavy',width:151,numerals:'tabular'})))),[])
  assert.deepEqual(validateManifest(manifest(oneMark(text({family:'rounded',weight:950,width:'condensed'})))),[])
  assert.deepEqual(validateManifest(manifest(oneMark(text({family:'rounded',weight:650,width:30,roundness:40})))),[])
  assert.deepEqual(validateManifest(manifest(oneMark(text({family:'serif',italic:true,caseForms:true})))),[])
  assert.deepEqual(validateManifest(manifest({...watch,marks:[hand,
    text({text:ref('$clock.weekday'),case:'upper',anchor:'end'}),text({text:ref('$clock.day'),family:'mono',anchor:'start'})]})),[])
  const code = (mark, at) => validateManifest(manifest(oneMark(mark))).find(d => d.path === rootPath+'/marks/0'+at)?.code
  assert.equal(code(text({font:'display'}), '/font'), 'UNKNOWN_FIELD')
  assert.equal(code(text({family:'display'}), '/family'), 'INVALID_SHAPE')
  // Fraunces has no width axis and stops at 900; Google Sans Code stops at 800.
  assert.equal(code(text({family:'serif',width:'expanded'}), '/width'), 'FONT_AXIS')
  assert.equal(code(text({family:'serif',weight:950}), '/weight'), 'FONT_AXIS')
  assert.equal(code(text({family:'mono',roundness:40}), '/roundness'), 'FONT_AXIS')
  assert.equal(code(text({family:'mono',weight:'black'}), '/weight'), undefined)
  assert.equal(code(text({case:'lower'}), '/case'), 'INVALID_SHAPE')
  assert.equal(code({...hand,shadow:'hard'}, '/shadow'), 'INVALID_SHAPE')
  assert.equal(code({...hand,rotate:[ref('$clock.day'),50,50],sweep:undefined}, '/rotate/0'), undefined)
  // A shadow is charged like a clip use.
  const shadows = {type:'repeat',count:sceneDevelopmentEnvelope.repeat,body:{type:'group',shadow:'soft',children:[line]}}
  const many = {type:'repeat',count:sceneDevelopmentEnvelope.expandedClipUses / sceneDevelopmentEnvelope.repeat + 1,body:shadows}
  assert.equal(validateManifest(manifest(oneMark(many)))[0]?.code,'COST_LIMIT')
})

test('groups blur by a literal standard deviation, charged like a clip use', () => {
  const glow = (blur) => ({type:'group',blur,children:[line]})
  assert.deepEqual(validateManifest(manifest(oneMark(glow(1.1)))),[])
  const code = (mark) => validateManifest(manifest(oneMark(mark))).find(d => d.path === rootPath+'/marks/0/blur')?.code
  assert.equal(code(glow(0)), 'INVALID_SHAPE')
  assert.equal(code(glow(13)), 'INVALID_SHAPE')
  assert.equal(code(glow(ref('$clock.day'))), 'INVALID_SHAPE')
  const blurred = {type:'repeat',count:sceneDevelopmentEnvelope.repeat,body:glow(1)}
  const many = {type:'repeat',count:sceneDevelopmentEnvelope.expandedClipUses / sceneDevelopmentEnvelope.repeat + 1,body:blurred}
  assert.equal(validateManifest(manifest(oneMark(many)))[0]?.code,'COST_LIMIT')
})

test('the scene clock binds a 24-hour hour and a PM flag, and $env.dark picks a value by theme', () => {
  const lamp = opacity => ({type:'group',opacity,children:[line]})
  const valid = opacity => assert.deepEqual(validateManifest(manifest(oneMark(lamp(opacity)))),[])
  valid(op('select',ref('$clock.pm'),1,0))
  valid(op('select',op('gte',ref('$clock.hour'),18),1,0))
  valid(op('select',ref('$env.dark'),0.6,0.9))
  const code = opacity => validateManifest(manifest(oneMark(lamp(opacity)))).find(d => d.path.startsWith(rootPath+'/marks/0/opacity'))?.code
  // The hour is a number, the PM flag and dark theme are booleans.
  assert.equal(code(ref('$clock.pm')), 'FIELD_TYPE')
  assert.equal(code(op('select',ref('$clock.hour'),1,0)), 'FIELD_TYPE')
  assert.equal(code(ref('$env.dark')), 'FIELD_TYPE')
  assert.equal(code(op('select',ref('$env.light'),1,0)), 'FIELD_MISSING')
  // A layout condition can switch on the theme too.
  assert.deepEqual(validateManifest(manifest({...watch,when:[{field:ref('$env.dark'),equals:true}]})),[])
})

test('gradient stop opacity is a literal or a light and dark pair', () => {
  const paints = stops => ({...watch,paints:{glow:{type:'radial',center:[50,50],radius:40,stops}},marks:[{type:'circle',center:[50,50],radius:40,fill:'glow'}]})
  assert.deepEqual(validateManifest(manifest(paints([[0,'accent',{light:0.2,dark:0.5}],[1,'accent',0]]))),[])
  const code = stops => validateManifest(manifest(paints(stops)))[0]?.code
  assert.equal(code([[0,'accent',{light:0.2}],[1,'accent']]), 'INVALID_SHAPE')
  assert.equal(code([[0,'accent',{light:0.2,dark:1.5}],[1,'accent']]), 'INVALID_SHAPE')
  assert.equal(code([[0,'accent',ref('$env.dark')],[1,'accent']]), 'INVALID_SHAPE')
})

test('an angular gradient turns around its centre and is charged for its slices', () => {
  const stops = [[0,'accent',0],[1,'accent']]
  const paints = paint => ({...watch,paints:{trail:paint},marks:[{type:'circle',center:[50,50],radius:40,fill:'trail'}]})
  const issues = paint => validateManifest(manifest(paints(paint)))
  assert.deepEqual(issues({type:'angular',center:[50,50],stops}),[])
  assert.deepEqual(issues({type:'angular',center:[50,50],start:-90,sweep:-270,stops}),[])
  assert.equal(issues({type:'angular',center:[50,50],sweep:400,stops})[0]?.code,'DOMAIN_MISMATCH')
  assert.equal(issues({type:'angular',center:[50,50],sweep:0,stops})[0]?.code,'INVALID_PAINT')
  assert.equal(issues({type:'angular',stops})[0]?.code,'INVALID_SHAPE')
  const cost = paint => measureSceneCost(paints(paint)).expandedSegments
  assert.equal(cost({type:'angular',center:[50,50],stops}) - cost({type:'radial',center:[50,50],radius:40,stops}),angularSlices)
})

test('gradient geometry follows the scene, a value or the clock', () => {
  const stops = [[0,'accent'],[1,'accent',0]]
  const issues = paint => validateManifest(manifest({...watch,paints:{wash:paint},marks:[{type:'circle',center:[50,50],radius:40,fill:'wash'}]}))
  assert.deepEqual(issues({type:'linear',from:[0,0],to:[0,ref('$scene.height')],stops}),[])
  assert.deepEqual(issues({type:'radial',center:[op('div',ref('$scene.width'),2),50],radius:40,stops}),[])
  assert.deepEqual(issues({type:'angular',center:[50,50],start:op('sub',ref('$clock.minuteAngle'),90),stops}),[])
  // Seconds are never redrawn, a gradient isn't repeated, and a radius is more than nothing.
  assert.equal(issues({type:'angular',center:[50,50],start:ref('$clock.secondAngle'),stops})[0]?.code,'SCOPE_INVALID')
  assert.equal(issues({type:'radial',center:[ref('$index'),50],radius:40,stops})[0]?.code,'SCOPE_INVALID')
  assert.equal(issues({type:'radial',center:[50,50],radius:0,stops})[0]?.code,'DOMAIN_MISMATCH')
  assert.equal(issues({type:'linear',from:[0,0],to:[0,ref('$clock.shortTime')],stops})[0]?.code,'FIELD_TYPE')
})

test('a stroke can be drawn in part, without a dash (HAK-735)', () => {
  const produce = mark => validateManifest(manifest(oneMark(mark))).map(issue => [issue.code,issue.path])
  const trimmed = {...line,transition:'draw',trim:[0,op('mapClamp',ref('$clock.minute'),0,59,0,1)]}
  assert.deepEqual(produce(trimmed),[])
  assert.deepEqual(produce({type:'path',commands:[['M',0,0],['L',5,5]],stroke:1,paint:'accent',trim:[0,0.5]}),[])
  assert.deepEqual(produce({...trimmed,dash:[2]}),[['INVALID_PAINT',rootPath+'/marks/0/trim']])
  assert.deepEqual(produce({type:'path',commands:[['M',0,0],['L',5,5]],fill:'accent',trim:[0,1]}),[['INVALID_PAINT',rootPath+'/marks/0/trim']])
  assert.equal(produce({...trimmed,trim:[0]})[0][0],'INVALID_SHAPE')
})

test('a drawing over a node takes no controls, and only one over each line knows its line (HAK-735)', () => {
  const over = (content,extra = {}) => manifest({type:'text',text:'Words',modifiers:[{op:'over',content,inset:-4,...extra}]})
  const codes = value => validateManifest(value).map(issue => issue.code)
  const lined = {...watch,marks:[{...line,trim:[0,op('div',ref('$scene.line'),ref('$scene.lines'))]}]}
  assert.deepEqual(codes(over(lined,{each:'line'})),[])
  assert.deepEqual(codes(over(watch,{behind:true})),[])
  assert.deepEqual(codes(over(lined)),['SCOPE_INVALID','SCOPE_INVALID'])
  assert.deepEqual(codes(manifest(lined)),['SCOPE_INVALID','SCOPE_INVALID'])
})

test('a select on a yes or no mixes its numbers while its change glides (HAK-735)', () => {
  const pick = op('select',ref('task.done'),10,2)
  const read = mix => Object.assign(() => true,{mix:() => mix})
  assert.equal(evaluateSceneNumber(pick,() => true),10)
  assert.equal(evaluateSceneNumber(pick,read(undefined)),10)
  assert.equal(evaluateSceneNumber(pick,read(0)),2)
  assert.equal(evaluateSceneNumber(pick,read(0.25)),4)
  assert.equal(evaluateSceneNumber(pick,read(1)),10)
})

const dots = {type:'dots',at:[0,0],pattern:'2.3a\nb.a',spacing:4,fill:['accent','primary']}

test('a dot pattern reads as runs, with repeats and empty places', () => {
  assert.deepEqual(readSceneDots(dots.pattern),{rows:2,columns:5,runs:[
    {fill:0,row:0,column:2,count:3},{fill:1,row:1,column:0,count:1},{fill:0,row:1,column:2,count:1}]})
  // Repeats that touch are one run, so a long pattern stays cheap.
  assert.equal(readSceneDots('100a28a').runs.length,1)
  for (const [pattern,at] of [['a?',1],['aj',1],['a12',2],['2\na',1],['129a',2],['128aa',4],['a\n'.repeat(128),255]])
    assert.equal(readSceneDots(pattern).problem?.at,at,pattern)
})

test('dots are validated, charged and take their pattern from data', () => {
  const at = mark => validateManifest(manifest(oneMark(mark))).map(({code,path}) => [code,path])
  assert.deepEqual(at(dots),[])
  assert.deepEqual(at({...dots,fill:'accent'}),[['DEFINITION_MISSING',rootPath+'/marks/0/pattern']])
  assert.deepEqual(at({...dots,fill:['accent','nope']}),[['DEFINITION_MISSING',rootPath+'/marks/0/fill/1']])
  assert.deepEqual(at({...dots,pattern:'a?'}),[['INVALID_SHAPE',rootPath+'/marks/0/pattern']])
  assert.deepEqual(at({...dots,spacing:0}),[['DOMAIN_MISMATCH',rootPath+'/marks/0/spacing']])
  assert.deepEqual(at({...dots,pattern:ref('$clock.hourAngle')}),[['FIELD_TYPE',rootPath+'/marks/0/pattern']])
  assert.deepEqual(at({...dots,pattern:ref('$clock.shortTime')}),[])
  const segments = pattern => measureSceneCost(oneMark({...dots,pattern})).expandedSegments
  assert.equal(segments('aaaa'),1)
  assert.equal(segments('80a'),10)
  assert.equal(segments(ref('$clock.shortTime')),2048)
})
