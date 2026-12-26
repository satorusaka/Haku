import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonicalJson, validateManifest } from '@haku/contracts/widgets'
import { choice, input, label, listSetting, repeatList, numberSetting, optionIconsSetting, row, setting, status, textSetting, value, widget } from 'haku-sdk/widgets'
import readout from '../../../examples/widgets/readout.ts'

test('the published SDK surface emits the same JSON as P1 without any author functions', () => {
  const spec = readFileSync(new URL('../../../docs/sdk/widgets/README.md',import.meta.url),'utf8')
  const fixture = JSON.parse(spec.split('### P1')[1].split('```json')[1].split('```')[0])
  const sensor = input('sensor','sensor.number.v1')
  const settings = {label:textSetting('Label','Room'),digits:numberSetting('Decimals',1,0,6)}
  const simple = widget('demo.readout-fixture','1.0.0','Readout',[sensor],{
    '1x1':value(sensor.field('value'),{unit:sensor.field('unit'),digits:sensor.field('digits'),fallback:'—'}),
    '2x1':row(label(setting(settings,'label')),value(sensor.field('value'),{unit:sensor.field('unit'),digits:setting(settings,'digits'),fallback:'—'})),
  },settings)
  assert.equal(canonicalJson(simple),canonicalJson(fixture))
  const built = widget('demo.simple','1.0.0','Readout',[sensor],{
    '2x1': row(label('Room'), value(sensor.field('value'), {unit:sensor.field('unit'),fallback:'—'})),
  })
  const authored = {
    formatVersion:1, kind:'widget', key:'demo.simple', release:'1.0.0', title:'Readout',
    inputs:{sensor:{capability:'sensor.number.v1'}}, settings:{},
    layouts:[{footprint:'2x1',root:{type:'row',children:[
      {type:'text',text:'Room',role:'label'},
      {type:'value',value:{ref:'sensor.value'},unit:{ref:'sensor.unit'},fallback:'—'},
    ]}}],
  }
  assert.equal(canonicalJson(built),canonicalJson(authored))
  assert.deepEqual(built,JSON.parse(canonicalJson(built)))
  assert.throws(() => widget('demo.test','1.0.0','Test',[sensor,sensor],{}),/alias/)
})

test('CLI emits stable canonical bytes, digest and a separate pointer map and shares the diagnostic contract', t => {
  const dir = mkdtempSync(join(tmpdir(),'haku-sdk-test-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const cli = fileURLToPath(new URL('../../../dev/widgets/widget-cli.ts',import.meta.url))
  const source = fileURLToPath(new URL('../../../examples/widgets/readout.ts',import.meta.url))
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{encoding:'utf8'})
  const expected = readFileSync(new URL('./readout.json',import.meta.url),'utf8')
  for (const name of ['first','second']) {
    const out = join(dir,name+'.json')
    const build = run('build',source,'--out',out)
    assert.equal(build.status,0,build.stderr)
    assert.equal(readFileSync(out,'utf8'),expected)
    assert.equal(readFileSync(out+'.sha256','utf8').trim(),createHash('sha256').update(expected).digest('hex'))
    assert.match(JSON.parse(readFileSync(out+'.map.json','utf8'))['/layouts/0/root/value'],/readout.ts:\d+:/)
    assert.equal(run('check',out).status,0)
  }
  const bad = structuredClone(readout)
  bad.layouts[1].root.children[1].value.ref = 'sensor.bad'
  const file = join(dir,'invalid.json')
  writeFileSync(file,JSON.stringify(bad))
  const check = run('check',file)
  assert.equal(check.status,1)
  assert.deepEqual(JSON.parse(check.stderr).diagnostics,validateManifest(bad))
})

test('status references read the widget or one input (doc 27)', () => {
  assert.deepEqual(status('stale'), { ref: '$status.stale' })
  assert.deepEqual(status('asOf', 'sensor'), { ref: '$status.inputs.sensor.asOf' })
})

test('clockWeekDay reads one day of the household week by position (HAK-302)', async () => {
  const { clock, clockWeekDay } = await import('../src/widgets/index.ts')
  assert.deepEqual(clockWeekDay(3).day, { ref: '$clock.week.3.day' })
  assert.deepEqual(clockWeekDay(0).today, { ref: '$clock.week.0.today' })
  assert.deepEqual(clock.week, { ref: '$clock.week' })
  assert.throws(() => clockWeekDay(7), RangeError)
})

test('sun names every host sun field (HAK-302)', async () => {
  const { sun } = await import('../src/widgets/index.ts')
  assert.deepEqual(sun.riseHour, { ref: '$sun.riseHour' })
  assert.deepEqual(sun.nextSetting, { ref: '$sun.nextSetting' })
  assert.deepEqual(Object.keys(sun), ['nextRising', 'nextSetting', 'rising', 'setting', 'riseHour', 'setHour', 'riseTime', 'setTime', 'daylight', 'minutesToNext', 'untilNext'])
})

test('capsule() declares the layout shape and keeps the other layout fields (HAK-270)', async () => {
  const { capsule } = await import('haku-sdk/widgets')
  const root = value(input('sensor','sensor.number.v1').field('value'))
  const manifest = widget('demo.capsule','1.0.0','Capsule',[input('sensor','sensor.number.v1')],{
    '4x1':capsule(root,{padding:'tight'}),'4x2':root,
  })
  assert.deepEqual(manifest.layouts.map(({footprint,shape,padding})=>({footprint,shape,padding})),
    [{footprint:'4x1',shape:'capsule',padding:'tight'},{footprint:'4x2',shape:undefined,padding:undefined}])
  assert.deepEqual(validateManifest(manifest),[])
})

test('backgroundSetting() and surface() spell the bare-tile contract (HAK-272)', async () => {
  const { backgroundSetting, surface, text } = await import('haku-sdk/widgets')
  assert.deepEqual(backgroundSetting(), { kind:'background', label:'Background', default:true })
  assert.deepEqual(surface('bare'), { ref:'$surface.bare' })
  const manifest = widget('demo.bare','1.0.0','Bare',[],{ '2x2':text('Hi') },{ background:backgroundSetting('Tile',false) })
  assert.deepEqual(validateManifest(manifest),[])
})

test('calendar inputs are optional unless required and may combine several calendars (HAK-353)', async () => {
  const { calendarInput, monthGrid } = await import('haku-sdk/widgets')
  const plain = calendarInput('cal', { span: 'month', maxItems: 60 })
  const several = calendarInput('cal', { span: 'month', maxItems: 60 }, { multiple: { max: 8 } })
  const needed = calendarInput('cal', { span: 'month', maxItems: 60 }, { required: true })
  const build = source => widget('demo.month', '1.0.0', 'Month', [source], { '4x4': monthGrid(source.events) })
  assert.deepEqual(build(plain).inputs.cal, { capability: 'calendar.range.v1', optional: true, range: { span: 'month', maxItems: 60 } })
  assert.deepEqual(build(several).inputs.cal.multiple, { max: 8 })
  assert.equal(build(needed).inputs.cal.optional, undefined)
  assert.deepEqual(validateManifest(build(several)).filter(item => item.severity === 'error'), [])
  // input() takes the same options for any capability; any but a calendar range reads as a list of entries (HAK-481).
  const temp = input('temp', 'sensor.number.v1', { optional: true, multiple: { max: 2 } })
  const manifest = widget('demo.temp', '1.0.0', 'Temp', [temp], { '2x2': value(temp.field('value')) })
  assert.deepEqual(manifest.inputs.temp, { capability: 'sensor.number.v1', optional: true, multiple: { max: 2 } })
  assert.ok(validateManifest(manifest).some(item => item.code === 'FIELD_MISSING'))
  const listed = widget('demo.temp', '1.0.0', 'Temp', [temp], { '2x2': repeatList(temp.entries, { limit: 2, item: entry => value(entry.value, { unit: entry.unit }) }) })
  assert.deepEqual(validateManifest(listed).filter(item => item.severity === 'error'), [])
})

test('list and optionIcons settings declare the Owner\'s options and icons, and a choice reads them (HAK-352)', () => {
  const control = input('control', 'control.mode.v1')
  const settings = {
    options: listSetting('Options', control.field('modes'), { max: 16 }),
    icons: optionIconsSetting('Icons', control.field('modes')),
    fixed: listSetting('Modes', [{ value: 'a', label: 'A', icon: 'bedtime' }, { value: 'b', label: 'B' }], { max: 2, initial: ['b'], offeredBy: control.field('modes') }),
  }
  assert.deepEqual(settings.options, { kind: 'list', label: 'Options', default: null, max: 16, options: { ref: 'control.modes' } })
  assert.deepEqual(settings.icons, { kind: 'optionIcons', label: 'Icons', default: {}, options: { ref: 'control.modes' } })
  assert.deepEqual(settings.fixed, { kind: 'list', label: 'Modes', default: ['b'], max: 2,
    options: [{ value: 'a', label: 'A', icon: 'bedtime' }, { value: 'b', label: 'B' }], offeredBy: { ref: 'control.modes' } })
  const segments = choice(control.field('mode'), control.action('setMode'), { label: 'Mode', arg: 'mode', options: control.field('modes'), limit: 4,
    owner: { order: setting(settings, 'options'), icons: setting(settings, 'icons') } })
  assert.deepEqual(validateManifest(widget('demo.owner-options', '1.0.0', 'Modes', [control], { '4x1': segments }, settings)), [])
})

test('the fit check draws a range layout at its corners, each as its placed size (doc 36)', async () => {
  const { fitTargets } = await import('../src/widgets/fit/fit.ts')
  const { widget: build, text: words } = await import('haku-sdk/widgets')
  const manifest = build('demo.range', '1.0.0', 'Range', [], { '3x2..8x3': words('list', 'body') })
  const placed = new Set(fitTargets(manifest, '3x2..8x3').map(target => target.footprint))
  assert.deepEqual([...placed], ['3x2', '8x2', '3x3', '8x3'])
})

test('pen draws a stroke, also in a repeat, and over draws on a node or its lines (HAK-735)', async () => {
  const { line, over, pen, repeat, scene, sceneLine } = await import('../src/widgets/index.ts')
  const stroke = line(0, 0, 9, 9, 1, 'accent', { trim: [0, 0.5] })
  assert.deepEqual(stroke.trim, [0, 0.5])
  assert.equal(pen(stroke).transition, 'draw')
  assert.equal(pen(repeat(3, () => stroke)).body.transition, 'draw')
  const mark = scene('fill', [stroke], { equivalent: 'Line' })
  assert.deepEqual(over(mark), { op: 'over', content: mark, inset: 0 })
  assert.deepEqual(over(mark, { each: 'line', behind: true, inset: -2 }), { op: 'over', content: mark, inset: -2, each: 'line', behind: true })
  assert.deepEqual([sceneLine.index, sceneLine.count], [{ ref: '$scene.line' }, { ref: '$scene.lines' }])
})
