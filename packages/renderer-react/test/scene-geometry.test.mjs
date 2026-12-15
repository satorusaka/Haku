import test from 'node:test'
import assert from 'node:assert/strict'
import { arcPath, pathData, sceneNumber, transformMatrix } from '../src/v3/scene-geometry.ts'
import { deriveSceneClock, deriveSweepAngles, sweepPeriods } from '../src/v3/scene-time.ts'
import { scenePaletteColors } from '../src/v3/model.ts'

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
  const { sceneViewport }=await import('../src/v3/scene-geometry.ts')
  assert.deepEqual(sceneViewport([100,100],undefined),{width:100,height:100,preserve:'xMidYMid meet'})
  assert.deepEqual(sceneViewport([100,100],{width:40,height:300}),{width:100,height:100,preserve:'xMidYMid meet'})
  assert.equal(sceneViewport('fill',undefined),undefined)
  assert.equal(sceneViewport('fill',{width:0,height:20}),undefined)
  assert.deepEqual(sceneViewport('fill',{width:151.996,height:88.004}),{width:152,height:88,preserve:'none'})
})

test('expression repeat counts floor, clamp to max and suppress invalid input', async ()=>{
  const { repeatCount }=await import('../src/v3/scene-geometry.ts')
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
  const { dashArray }=await import('../src/v3/scene-geometry.ts')
  const unit=ref=>ref==='$scene.unit'?0.75:undefined
  assert.equal(dashArray(undefined,unit),undefined)
  assert.equal(dashArray([4,{op:'mul',args:[4,{ref:'$scene.unit'}]}],unit),'4 3')
  assert.equal(dashArray([{ref:'$missing.value'}],unit),undefined)
  assert.equal(dashArray([{op:'sub',args:[0,2]}],unit),undefined)
})
