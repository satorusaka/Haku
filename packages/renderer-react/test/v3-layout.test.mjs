import test from 'node:test'
import assert from 'node:assert/strict'
import { allocateTracks, snapEdges } from '../src/v3/layout.ts'
import { validateManifest } from '@haku/contracts/v3'
import { widget, label, grid, flex, fixed, intrinsic, cell, value, alternatives, modify, frame, overlay } from '@haku/sdk/v3'

const need = (start,span,minimum,preferred=minimum) => ({start,span,minimum,preferred})
test('v3 tracks assign fixed, intrinsic and spanning flexible content in document 14 order',()=>{
  const tracks = [fixed(40),intrinsic(),flex()]
  const result = allocateTracks(tracks,[need(1,1,30,68)],300,6)
  assert.deepEqual(result,{sizes:[40,68,180],feasible:true})
  assert.equal(result.sizes[1]+result.sizes[2]+6,254)
  assert.deepEqual(allocateTracks([flex(),flex(2)],[need(0,2,90)],120,0).sizes,[40,80])
  assert.equal(allocateTracks([fixed(10)],[need(0,1,11)],200,0).feasible,false)
  assert.equal(allocateTracks(tracks,[need(0,3,301)],300,6).feasible,false)
  assert.deepEqual(snapEdges([100/3,100/3,100/3],0,1),[33,34,33])
  assert.equal(snapEdges([100/3,100/3,100/3],0,2).reduce((a,b)=>a+b),100)
})

test('v3 layout validation rejects overlap, bad spans, cyclic sizing and missing required values',()=>{
  const check = root => validateManifest(widget('demo.geometry','1.0.0','Geometry',[],{'4x2':root})).map(x=>x.code)
  const c = cell(1,1,label('A'))
  assert.deepEqual(check(grid([flex()],[flex()],[c,c])),['GRID_OVERLAP'])
  assert.deepEqual(check(grid([flex()],[flex()],[{...c,rowSpan:2}])),['GRID_BOUNDS'])
  assert.ok(check(modify(label('X'),frame({width:'100%'}))).length)
  assert.ok(check(modify(label('X'),overlay(modify(label('Y'),frame({height:-1}))))).length)
  assert.deepEqual(check(alternatives(value(11),value(12))),['REQUIRED_CONTENT'])
})
