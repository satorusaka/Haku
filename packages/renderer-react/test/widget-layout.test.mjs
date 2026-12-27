import test from 'node:test'
import assert from 'node:assert/strict'
import { allocateTracks, snapEdges } from '../src/widgets/layout.ts'
import { validateManifest } from '@haku/contracts/widgets'
import { widget, label, grid, flex, fixed, intrinsic, cell, value, alternatives, modify, frame, overlay } from 'haku-sdk/widgets'

const need = (start,span,minimum,preferred=minimum) => ({start,span,minimum,preferred})
test('tracks assign fixed, intrinsic and spanning flexible content in document 14 order',()=>{
  const tracks = [fixed(40),intrinsic(),flex()]
  const result = allocateTracks(tracks,[need(1,1,30,68)],300,6)
  assert.deepEqual(result,{sizes:[40,68,180],feasible:true})
  assert.equal(result.sizes[1]+result.sizes[2]+6,254)
  assert.deepEqual(allocateTracks([flex(),flex(2)],[need(0,2,90)],120,0).sizes,[40,80])
  assert.equal(allocateTracks([fixed(10)],[need(0,1,11)],200,0).feasible,false)
  // A shortfall under a pixel is the zoom's rounding: a 1 px hairline in a 1.34 track at 74% (Climate).
  assert.equal(allocateTracks([fixed(0.99)],[need(0,1,1)],200,0).feasible,true)
  assert.equal(allocateTracks([fixed(40),intrinsic()],[need(0,2,301)],300,6).feasible,false)
  // Flex tracks share by weight (HAK-455): content that fits its share doesn't move them…
  assert.deepEqual(allocateTracks([flex(3),flex(2)],[need(1,1,150,400)],500,0).sizes,[300,200])
  // …and content that can't get that small keeps its minimum while the others share the rest, as CSS 1fr.
  assert.deepEqual(allocateTracks([intrinsic(),flex(),flex()],[need(0,1,60),need(1,1,120)],260,0).sizes,[60,120,80])
  assert.deepEqual(allocateTracks([flex(),flex()],[need(0,1,10),need(1,1,300)],200,0).feasible,false)
  assert.deepEqual(snapEdges([100/3,100/3,100/3],0,1),[33,34,33])
  assert.equal(snapEdges([100/3,100/3,100/3],0,2).reduce((a,b)=>a+b),100)
})

test('layout validation rejects overlap, bad spans, cyclic sizing and missing required values',()=>{
  const check = root => validateManifest(widget('demo.geometry','1.0.0','Geometry',[],{'4x2':root})).map(x=>x.code)
  const c = cell(1,1,label('A'))
  assert.deepEqual(check(grid([flex()],[flex()],[c,c])),['GRID_OVERLAP'])
  assert.deepEqual(check(grid([flex()],[flex()],[{...c,rowSpan:2}])),['GRID_BOUNDS'])
  assert.ok(check(modify(label('X'),frame({width:'100%'}))).length)
  assert.deepEqual(check(modify(label('X'),frame('fill'))),[])
  assert.deepEqual(check(modify(label('X'),frame({maxWidth:'50%'}))),[])
  for (const maxWidth of ['0%','101%','12.5%','50',50]) assert.ok(check(modify(label('X'),frame({maxWidth}))).length,String(maxWidth))
  assert.deepEqual(check(modify(label('X'),frame({height:'fill',width:40}))),[])
  assert.ok(check(modify(label('X'),overlay(modify(label('Y'),frame({height:-1}))))).length)
  assert.deepEqual(check(alternatives(value(11),value(12))),['REQUIRED_CONTENT'])
})
