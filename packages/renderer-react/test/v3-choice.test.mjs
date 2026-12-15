import test from 'node:test'
import assert from 'node:assert/strict'
import { choiceOptions, choiceRows, focusIndex } from '../src/v3/choice-model.ts'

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
