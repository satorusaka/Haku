import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { choiceChips, choiceOptions, choiceRows, focusIndex } from '../src/widgets/choice-model.ts'

const ref = ref => ({ref})
const report = {mode:'eco',modes:['eco','boost','eco',7,'away_home','sleep'],labels:{boost:'Turbo',sleep:'  '},icons:{eco:'leaf-x',boost:'local_fire_department'}}

test('a choice names its options from the device, then the author, then the option itself (HAK-294)', () => {
  const choice = {options:ref('control.modes'),labels:{boost:'Boost',eco:'Eco'},icons:{eco:'mode_fan'},
    reported:{labels:ref('control.labels'),icons:ref('control.icons')}}
  assert.deepEqual(choiceOptions(choice,{control:report}),[
    // The device's icon must be a Haku icon name; an unknown one falls back to the author's.
    {value:'eco',label:'Eco',icon:'mode_fan'},
    {value:'boost',label:'Turbo',icon:'local_fire_department'},
    {value:'away_home',label:'Away home'},
    // A blank reported label is no label.
    {value:'sleep',label:'Sleep'},
  ])
  // Each option once, strings only, the first `limit` in list order.
  assert.deepEqual(choiceOptions(choice,{control:report},2).map(option=>option.value),['eco','boost'])
  assert.deepEqual(choiceOptions(choice,{control:{modes:null}}),[])
})

test('choice segments arrange as v2 did, and arrow keys move between rows (HAK-294)', () => {
  assert.deepEqual(choiceRows(0),[])
  assert.deepEqual(choiceRows(5),[5])
  assert.deepEqual(choiceRows(2,'stack'),[1,1])
  assert.deepEqual(choiceRows(3,'balanced'),[3])
  assert.deepEqual(choiceRows(7,'balanced'),[4,3])
  const rows = [4,3]
  assert.equal(focusIndex('ArrowRight',3,0,0,rows,7),3)
  assert.equal(focusIndex('ArrowLeft',4,1,4,rows,7),4)
  assert.equal(focusIndex('ArrowDown',1,0,0,rows,7),5)
  assert.equal(focusIndex('ArrowUp',6,1,4,rows,7),3)
  assert.equal(focusIndex('ArrowDown',5,1,4,rows,7),5)
  assert.equal(focusIndex('End',0,0,0,rows,7),6)
  assert.equal(focusIndex('ArrowDown',0,0,0,[1,1],2),1)
  assert.equal(focusIndex('Enter',0,0,0,rows,7),undefined)
})

test('a choice follows the Owner\'s order, hides the rest and draws the Owner\'s icons first (HAK-352)', () => {
  const choice = {options:ref('control.modes'),icons:{eco:'mode_fan'},reported:{icons:ref('control.icons')},
    owner:{order:ref('$settings.options'),icons:ref('$settings.icons')}}
  const scope = settings => ({control:report,$settings:settings})
  // Null follows the device: its options, in its order.
  assert.deepEqual(choiceOptions(choice,scope({options:null,icons:{}})).map(option=>option.value),['eco','boost','away_home','sleep'])
  // The Owner's order, without the options it hides or ones the device no longer offers.
  assert.deepEqual(choiceOptions(choice,scope({options:['sleep','gone','eco'],icons:{}})).map(option=>option.value),['sleep','eco'])
  assert.deepEqual(choiceOptions(choice,scope({options:['sleep','gone','eco'],icons:{}}),1).map(option=>option.value),['sleep'])
  // The Owner's icon comes before the device's and the author's; a name that isn't a Haku icon is ignored.
  const icons = choiceOptions(choice,scope({options:null,icons:{eco:'bedtime',boost:'not-an-icon'}}))
  assert.equal(icons[0].icon,'bedtime')
  assert.equal(icons[1].icon,'local_fire_department')
  // Excluded options never show.
  assert.deepEqual(choiceOptions({...choice,exclude:['eco','sleep']},scope({options:null,icons:{}})).map(option=>option.value),['boost','away_home'])
})

test('chips draw v2\'s mode chips: a button per option, the current one lit and always shown (HAK-352)', () => {
  const node = {type:'choice',value:ref('zone.mode'),action:{input:'zone',name:'setMode'},arg:'mode',label:'Mode',limit:3,appearance:'chips',
    options:ref('zone.modes'),icons:{auto:'thermostat_auto',heat:'local_fire_department',cool:'ac_unit'},owner:{order:ref('$settings.modes')}}
  const scope = mode => ({zone:{mode,modes:['off','cool','auto','heat','fan_only']},$settings:{modes:['auto','heat','fan_only','cool']}})
  const chips = choiceChips(node,scope('heat'))
  assert.equal(chips.type,'row')
  assert.deepEqual(chips.children.map(chip=>[chip.args.mode,chip.emphasis]),[['auto','subdued'],['heat','muted'],['fan_only','subdued']])
  assert.deepEqual(chips.children[0].style,{type:'icon',name:'thermostat_auto',size:24})
  // Without a glyph the chip shows the option's name.
  assert.deepEqual(chips.children[2].style,{type:'text',text:'Fan only',role:'label'})
  // Past the limit the current mode takes the last chip's place.
  assert.deepEqual(choiceChips(node,scope('cool')).children.map(chip=>[chip.args.mode,chip.emphasis]),[['auto','subdued'],['heat','subdued'],['cool','muted']])
  // Off is no chip, so none is lit.
  assert.ok(choiceChips(node,scope('off')).children.every(chip=>chip.emphasis==='subdued'))
})

test('segment labels keep words whole and break inside one only once fitting fails (HAK-366)', () => {
  const css = readFileSync(new URL('../src/widgets/style.css', import.meta.url), 'utf8')
  const rule = selector => css.match(new RegExp(selector.replace(/[[\].]/g, '\\$&') + '\\s*\\{([^}]*)\\}'))?.[1] ?? ''
  assert.match(rule('.hw-segment-label'), /overflow-wrap:\s*normal/)
  assert.match(rule('.hw-segment-label[data-break]'), /overflow-wrap:\s*anywhere/)
  // A missing target's caption sits out of flow above "—", so it must not take the reading's width (v2 kept "Target").
  const surfaces = readFileSync(new URL('../src/widgets/control-surfaces.css', import.meta.url), 'utf8')
  assert.match(surfaces, /\[data-controls\] output \.hw-text\[data-role="label"\] \{[^}]*max-width:none/)
})
