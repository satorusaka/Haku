import test from 'node:test'
import assert from 'node:assert/strict'
import { drawerTitle, findPage, onlyChoice, optionLabel, rowNumberText, visibleDrawer } from '../src/widgets/drawer-model.ts'
import { warmthColor, warmthGradient } from '../src/widgets/warmth.ts'

const ref = ref => ({ref})
const action = name => ({input:'zone',name})
const choice = (label,field,list,extra={}) => ({kind:'choice',label,value:ref('zone.'+field),action:action('set'+label),arg:field,options:ref('zone.'+list),...extra})
const drawer = {sections:[
  {rows:[{kind:'toggle',label:'Power',value:ref('zone.isOn'),action:action('setPower'),arg:'isOn'}]},
  {label:'Mode',rows:[choice('Mode','mode','modes',{labels:{heat_cool:'Heat/Cool'},icons:{heat:'fire'}})]},
  {label:'Swing',rows:[{kind:'pair',rows:[choice('Swing','swing','swingModes'),choice('Tilt','tilt','tiltModes')]}]},
  {label:'Members',when:[{field:ref('zone.group'),equals:true}],rows:[{kind:'toggles',label:'Members',items:ref('zone.members'),
    itemLabel:ref('$item.name'),value:ref('$item.isOn'),action:action('setMember'),arg:'isOn',args:{member:ref('$item.id')}}]},
]}
const report = {isOn:true,mode:'heat',modes:['heat','heat_cool','heat',7],swing:'on',swingModes:['on','off'],tiltModes:[],group:true,
  members:[{id:'a',name:'Lamp',isOn:true},{id:'b',name:'',isOn:false},{id:'c',name:'Desk',isOn:false}]}
const resource = (actions,availability='ready') => ({zone:{id:'z',label:'Living room',capability:'climate.control.v1',report,actions,availability,complete:true}})
const all = ['setPower','setMode','setSwing','setTilt','setMember']

test('the drawer shows rows whose action the device takes, options it offers and sections whose when holds', () => {
  const sections = visibleDrawer(drawer,{zone:report},resource(all))
  assert.deepEqual(sections.map(section=>section.label),[undefined,'Mode','Swing','Members'])
  const mode = sections[1].rows[0]
  assert.deepEqual(mode.options,[{value:'heat',label:'Heat',icon:'fire'},{value:'heat_cool',label:'Heat/Cool'}])
  // A pair with one half left draws that half as a full-width choice.
  assert.equal(sections[2].rows[0].kind,'choice')
  assert.equal(sections[2].rows[0].path,'drawer.2.0.0')
  assert.deepEqual(sections[3].rows[0].items.map(item=>[item.label,item.isOn,item.args.member]),[['Lamp',true,'a'],['Desk',false,'c']])
  assert.equal(findPage(sections,'drawer.2.0.0'),sections[2].rows[0])
  assert.equal(findPage(sections,'drawer.9.9'),undefined)
  // A ready device that doesn't take an action hides its row; a stale one keeps it, disabled.
  assert.deepEqual(visibleDrawer(drawer,{zone:report},resource(['setMode'])).map(section=>section.label),['Mode'])
  assert.equal(visibleDrawer(drawer,{zone:report},resource([],'stale')).length,4)
  assert.equal(visibleDrawer(drawer,{zone:{...report,group:false}},resource(all)).length,3)
})

test('a drawer choice row keeps the Owner\'s order, hidden options and icons (HAK-352)', () => {
  const owned = {sections:[{rows:[choice('Mode','mode','modes',{exclude:['off'],icons:{heat:'fire'},
    owner:{order:ref('$settings.options'),icons:ref('$settings.icons')}})]}]}
  const scope = {zone:{...report,modes:['off','heat','heat_cool','cool']},$settings:{options:['cool','heat','off'],icons:{heat:'bedtime'}}}
  const [section] = visibleDrawer(owned,scope,resource(all))
  assert.deepEqual(section.rows[0].options,[{value:'cool',label:'Cool'},{value:'heat',label:'Heat',icon:'bedtime'}])
})

test('a drawer of one long choice opens on its list, and the title falls back to the device then the widget', () => {
  const long = {sections:[{rows:[choice('Mode','mode','modes')]}]}
  const many = {...report,modes:['a','b','c','d','e','f']}
  assert.equal(onlyChoice(visibleDrawer(long,{zone:many},resource(all)))?.options.length,6)
  assert.equal(onlyChoice(visibleDrawer(long,{zone:report},resource(all))),undefined)
  const manifest = {title:'Climate',inputs:{zone:{capability:'climate.control.v1'}},drawer:long}
  assert.deepEqual(drawerTitle(manifest,{zone:report},resource(all)),{title:'Living room',subtitle:'Climate'})
  assert.deepEqual(drawerTitle(manifest,{},{}),{title:'Climate'})
  assert.deepEqual(drawerTitle({...manifest,drawer:{...long,title:'Upstairs'}},{},{}),{title:'Upstairs',subtitle:'Climate'})
  assert.equal(optionLabel('fan_only'),'Fan only')
})

test('the warmth groove runs warm to cool across its kelvin range', () => {
  assert.equal(warmthColor(1000),warmthColor(2000))
  assert.equal(warmthColor(2000),'oklch(0.74 0.16 58)')
  assert.equal(warmthColor(6500),'oklch(0.8 0.08 248)')
  assert.match(warmthGradient(2700,6500),/^linear-gradient\(to right, oklch\(0\.8 0\.14 70\) calc\(var\(--hw-ruler-end, 0px\) \+ 0 \* .*oklch\(0\.8 0\.08 248\) calc\(var\(--hw-ruler-end, 0px\) \+ 1 \* /)
})

test('every glyph the drawer draws is in the bundled icon set', async () => {
  const { readFile } = await import('node:fs/promises')
  const { namedIcons } = await import('../src/display/icons.ts')
  const source = await readFile(new URL('../src/widgets/drawer.tsx', import.meta.url), 'utf8')
  // Each Glyph's name, as a string or an expression of quoted names (`part === 'increment' ? 'add' : 'remove'`).
  const names = [...source.matchAll(/<Glyph\b[^>]*?\bname=(?:"([^"]+)"|\{([^}]*)\})/g)]
    .flatMap(([, plain, expression]) => plain ? [plain] : [...expression.matchAll(/'([^']+)'/g)].map(match => match[1]))
    .filter(name => name !== 'increment')
  for (const name of ['add', 'remove', 'chevron_right', 'chevron_left', 'close', 'power_settings_new']) assert.ok(names.includes(name), name)
  for (const name of names) assert.ok(Object.hasOwn(namedIcons, name), `${name} is not a bundled icon`)
  assert.match(source, /namedIcons\.more_horiz\b/)
})

test('a drawer stepper shows the digits of its step, also a step the device reports', () => {
  const target = {kind:'stepper',label:'Target',value:ref('zone.target'),action:action('setTarget'),arg:'target',unit:'°',
    domain:{min:ref('zone.min'),max:ref('zone.max'),step:ref('zone.step')}}
  const scope = step => ({zone:{target:24,min:16,max:30,step}})
  assert.equal(rowNumberText(target,24,scope(0.5),'en-GB'),'24.0°')
  assert.equal(rowNumberText(target,21.5,scope(0.5),'en-GB'),'21.5°')
  assert.equal(rowNumberText(target,21.5,scope(0.1),'de-DE'),'21,5°')
  assert.equal(rowNumberText(target,22,scope(1),'en-GB'),'22°')
  // No step reported, or a nonsense one, reads in whole numbers.
  assert.equal(rowNumberText(target,21.5,scope(undefined),'en-GB'),'22°')
  assert.equal(rowNumberText(target,21.5,scope(-1),'en-GB'),'22°')
  assert.equal(rowNumberText({...target,domain:{min:16,max:30,step:0.5}},24,{},'en-GB'),'24.0°')
  assert.equal(rowNumberText(target,null,scope(0.5),'en-GB'),'—')
  assert.equal(rowNumberText({kind:'level',label:'Warmth',min:1000,max:12000,step:50,unit:' K'},3000,{},'en-GB'),'3,000 K')
})
