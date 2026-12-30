// Run from the repository root with node packages/renderer-react/visual/widget-layout.mjs.
// Exercise the same browser-facing renderer and font assets used for trusted publication.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import blind from '../../../examples/widgets/blind.ts'
import activity from '../../../examples/widgets/activity.ts'
import { build } from 'vite'
import { widget, baseline, grid, fixed, flex, cell, frame, padding, clip, background,
  modify, overlay, label, text, value, optional, preferred, row, stack, bleed, alternatives, scene, sceneSize, rect, line, sub, repeat, div, mul } from 'haku-sdk/widgets'

const entry = 'packages/renderer-react/visual/widget-layout-entry.mjs'
const result = await build({
  configFile:false,envFile:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry,name:'LayoutProof',formats:['iife']}},
})
const files = [result].flat().flatMap(item=>item.output)
const browser = await chromium.launch({channel:'chrome'})
try {
  const page = await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*', route=>route.abort())
  await page.addStyleTag({content:files.find(x=>x.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(x=>x.type==='chunk').code})
  const mount = async (root,env={}) => page.evaluate(async props=>{
    window.mount(props)
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return window.report()
  },{manifest:widget('demo.layout','1.0.0','Layout',[],{'4x2':root}),resources:{},footprint:'4x2',env})
  const size = async op => page.locator('[data-op="'+op+'"]').first().evaluate(e=>[e.offsetWidth,e.offsetHeight])
  const base = frame({width:80,height:20})
  await mount(modify(label('X'),base,padding(6),background('accent'),clip(4)))
  assert.deepEqual(await size('background'),[92,32])
  await mount(modify(label('X'),base,background('accent'),padding(6)))
  assert.deepEqual(await size('background'),[80,20])
  await mount(modify(label('X'),frame({width:100}),padding(6)))
  assert.equal((await size('padding'))[0],112)
  await mount(modify(label('X'),padding(6),frame({width:100})))
  assert.equal((await size('frame'))[0],100)
  for(const direction of ['ltr','rtl']) {
    await mount(modify(label('X'),frame({width:96,height:96}),
      overlay(modify(label('Y'),frame({width:16,height:16})),'topEnd',4)),{direction})
    const badge = await page.locator('.hw-decoration').evaluate(e=>[e.offsetLeft,e.offsetTop])
    assert.deepEqual(badge,[direction==='ltr'?76:4,4])
    assert.deepEqual(await size('overlay'),[96,96])
  }
  // HAK-288: beside the node, past its trailing edge, without taking space; the fit check still sees it leave the tile.
  for(const direction of ['ltr','rtl']) {
    const report = await mount(row(modify(label('Time'),frame({width:96,height:40}),
      overlay(modify(label('PM'),frame({width:20,height:16})),'trailingTop',4)),label('Next')),{direction})
    assert.equal(report.status,'ok')
    const [anchor,mark] = await page.evaluate(()=>[...document.querySelectorAll('[data-op="frame"]')].slice(0,2).map(e=>e.getBoundingClientRect().toJSON()))
    assert.equal(direction==='ltr' ? mark.left - anchor.right : anchor.left - mark.right,4)
    assert.equal(mark.top,anchor.top)
    assert.deepEqual(await size('overlay'),[96,40])
    assert.equal(await page.locator('.hw-decoration').getAttribute('aria-hidden'),null)
  }
  const bottom = await mount(modify(label('Time'),frame({width:96,height:40}),overlay(modify(label('PM'),frame({width:20,height:16})),'trailingBottom',0)))
  assert.equal(bottom.status,'ok')
  const [timeBox,pmBox] = await page.evaluate(()=>[...document.querySelectorAll('[data-op="frame"]')].slice(0,2).map(e=>e.getBoundingClientRect().toJSON()))
  assert.equal(pmBox.bottom,timeBox.bottom)
  // HAK-354: tracked text beside its node hands its trailing spacing back as margin; it still draws whole, not "P…".
  for(const size of [10,14,21]) {
    await mount(modify(label('Time'),frame({width:96,height:40}),
      overlay(text('PM','caption',{family:'mono',weight:600,size,tracking:'wide'}),'trailingTop',4)))
    const [scroll,client] = await page.locator('.hw-decoration .hw-text').evaluate(e=>[e.scrollWidth,e.clientWidth])
    assert.ok(scroll <= client, `PM at ${size} clipped: ${scroll} > ${client}`)
  }
  const outside = await mount(stack({axis:'horizontal',justify:'end'},modify(label('Time'),frame({width:96,height:40}),
    overlay(modify(label('PM'),frame({width:30,height:16})),'trailingTop',4))))
  assert.equal(outside.status,'REQUIRED_OVERFLOW')
  // HAK-286: a numeral trimmed to cap height is measured by its box, not its untrimmed line, and still overflows honestly.
  const numeral = size => value(42,{typography:{family:'rounded',weight:650,width:30,size,trim:'cap'}})
  const trimmed = await mount(numeral(150))
  assert.equal(trimmed.status,'ok')
  const capBox = await page.locator('.hw-value').evaluate(e=>{
    // The box pads .12em past the cap top and baseline as clip room for ink, and takes it back with a negative margin.
    const style = getComputedStyle(e)
    return [e.getBoundingClientRect().height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom),parseFloat(style.paddingTop),parseFloat(style.marginTop)]
  })
  assert.ok(Math.abs(capBox[0] - 150 * 0.719) < 2, `cap box ${capBox}`)
  assert.deepEqual(capBox.slice(1),[18,-18])
  // 240 draws a 173 px cap box, past the 160 px tile.
  assert.equal((await mount(numeral(240))).status,'REQUIRED_OVERFLOW')
  await mount(baseline(label('X'),value(5)))
  assert.equal(await page.locator('.hw-row').evaluate(e=>getComputedStyle(e).alignItems),'baseline')
  await mount(grid([fixed(40),fixed(68),flex()],[flex()],[cell(1,1,label('A')),cell(1,2,label('B'),1,2)],6),{width:316})
  // 316 minus the regular 14 px inset on each side leaves 288: 40 + 6 + 68 + 6 + flex 168, so the spanning cell is 68 + 6 + 168.
  assert.equal(await page.locator('.hw-cell').last().evaluate(e=>e.offsetWidth),242)
  // Doc 24: regular is the default inset, tight and loose are chosen by name, and both scale with zoom.
  for (const [padding,zoom,inset] of [[undefined,100,14],['tight',100,8],['loose',100,20],[undefined,75,10.5],[6,100,6]]) {
    await mount(padding===undefined ? label('X') : {padding,root:label('X')},{zoom})
    assert.equal(await page.locator('.hw').evaluate(e=>parseFloat(getComputedStyle(e).paddingLeft)),inset,`${padding ?? 'regular'} at ${zoom}%`)
  }
  // A backdrop fills the whole tile under the content; a bled child reaches the edges it names while siblings keep the inset.
  const fill = scene('fill',[rect(0,0,sceneSize.width,sceneSize.height,'accent')],{equivalent:'Fill'})
  await mount({backdrop:fill,root:stack({axis:'vertical',align:'stretch',fill:true},label('Title'),modify(fill,bleed('horizontal'),bleed('bottom')))},{width:316,height:316})
  const edges = await page.evaluate(()=>{
    const tile = document.querySelector('.hw').getBoundingClientRect()
    const box = e => { const r = e.getBoundingClientRect(); return [r.left-tile.left,r.top-tile.top,tile.right-r.right,tile.bottom-r.bottom].map(Math.round) }
    return {backdrop:box(document.querySelector('.hw-backdrop svg')),bled:box(document.querySelector('.hw-column svg')),
      // Text pads its box as clip room for ink (composition.css); the line itself stays at the inset.
      title:box(document.querySelector('.hw-text')).map((edge,i)=>i%2 ? Math.round(edge+parseFloat(getComputedStyle(document.querySelector('.hw-text')).paddingTop)) : edge)}
  })
  assert.deepEqual(edges.backdrop,[0,0,0,0])
  assert.deepEqual([edges.bled[0],edges.bled[2],edges.bled[3]],[0,0,0])
  assert.ok(edges.bled[1]>14)
  assert.deepEqual(edges.title.slice(0,2),[14,14])
  const wide = modify(value(15),frame({width:500}))
  assert.equal((await mount(wide)).status,'REQUIRED_OVERFLOW')
  const fallback = await mount(alternatives(wide,value(15)))
  assert.equal(fallback.status,'ok')
  assert.equal(fallback.alternative,1)
  const ordered = await mount(row(preferred(value(33)),optional(wide),value(19)))
  assert.deepEqual(ordered.removed,['/layouts/0/root/children/1/modifiers/0'])
  assert.equal((await mount(row(value(4),value(5)))).status,'ok')
  for (const zoom of [75,100]) {
    const control = {type:'stepper',label:'Room',arg:'target',value:{ref:'room.target'},
      action:{input:'room',name:'setTarget'},domain:{min:16,max:30,step:1}}
    const report = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      return window.report()
    },{manifest:widget('demo.climate','1.0.0','Climate',[{alias:'room',capability:'climate.control.v1'}],{'4x2':control}),
       footprint:'4x2',env:{zoom},resources:{room:{capability:'climate.control.v1',report:{target:23},availability:'ready',actions:['setTarget']}}})
    assert.equal(report.status,'ok')
    const buttons = page.locator('.hw-stepper button')
    assert.equal(await buttons.count(),2)
    for (const button of await buttons.all()) {
      const bounds = await button.boundingBox()
      assert.ok(bounds.width>=44 && bounds.height===44*zoom/100)
      assert.ok(await button.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return [-21,21].every(offset=>el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2+offset)))
      }))
    }
    await buttons.last().evaluate(el=>{el.style.transform='translateX(-'+(el.offsetLeft-el.parentElement.firstElementChild.offsetLeft)+'px)'})
    assert.equal(await page.evaluate(()=>window.report().status),'REQUIRED_OVERFLOW')
    await buttons.last().evaluate(el=>{el.style.transform=''})
  }
  // Fill scenes draw in the pixels they receive: one declaration reaches every edge, and $scene reads the real size.
  for (const [width,height] of [[316,148],[148,316]]) {
    const filled = scene('fill',[rect(0,sub(sceneSize.height,2),sceneSize.width,2,'accent'),
      line(0,0,sceneSize.width,sceneSize.height,1,'accent')],{equivalent:'Fill proof'})
    await mount(modify(filled,frame({width,height})),{width:316,height:316})
    const svg = page.locator('svg[data-fit="fill"]')
    assert.deepEqual(await svg.evaluate(e=>[e.viewBox.baseVal.width,e.viewBox.baseVal.height,e.getAttribute('preserveAspectRatio')]),[width,height,'none'])
    assert.deepEqual(await svg.locator('g rect').evaluate(e=>[+e.getAttribute('y'),+e.getAttribute('width')]),[height-2,width])
    // A fixed-size scene keeps its logical coordinates and letterboxes.
    await mount(modify(scene([100,100],[line(0,0,sceneSize.width,sceneSize.height,1,'accent')],{equivalent:'Contain proof'}),frame({width,height})),{width:316,height:316})
    assert.deepEqual(await page.locator('svg[data-scene]').evaluate(e=>[e.viewBox.baseVal.width,e.getAttribute('preserveAspectRatio'),+e.querySelector('line').getAttribute('x2')]),[100,'xMidYMid meet',100])
  }
  // A bar in a framed column keeps the frame's width at every zoom: its rounded height must not feed its width (HAK-640).
  for (const zoom of [75,85,95,100,105,120,140]) {
    const bar = modify(scene('fill',[rect(0,0,sceneSize.width,4,'accent')],{equivalent:'Bar'}),frame({width:'fill',height:4}))
    await mount(row(modify(stack({axis:'vertical',align:'stretch',gap:3},label('8 %'),bar),frame({width:72}))),{width:632,height:316,zoom})
    await page.waitForTimeout(400)
    const drawn = await page.locator('svg[data-fit="fill"]').evaluate(e=>e.getBoundingClientRect().width)
    assert.ok(Math.abs(drawn-72*zoom/100)<0.1,`a 72-unit bar is ${drawn} px wide at ${zoom}%`)
  }
  // Size-derived repeats keep a fixed pitch: a taller box draws more slats, and a fill scene draws in layout units, so 75% draws the same count.
  for (const [height,zoom,expected] of [[80,100,10],[160,100,20],[160,75,20]]) {
    const pitch = 8
    const slats = scene('fill',[repeat({count:div(sceneSize.height,pitch),max:60},i=>rect(0,mul(i,pitch),sceneSize.width,6,'accent'))],{equivalent:'Slats'})
    await mount(modify(slats,frame({width:100,height})),{width:316,height:316,zoom})
    assert.equal(await page.locator('svg[data-fit="fill"] g rect').count(),expected,`slats at ${height}px, ${zoom}%`)
  }
  // A full-tile range with a corner chip: the chip sits top-trailing over the drawing, fits at 75% and keeps its own target.
  const cover = {id:'c',label:'Blind',capability:'cover.position.v1',report:{state:'opening',position:30,supports:{stop:true,position:true}},
    actions:['setPosition','stop'],availability:'ready',complete:true}
  for (const zoom of [100,75]) {
    const side = 152*zoom/100
    const placed = await page.evaluate(async props=>{
      window.mount({...props,onIntent:async()=>{}})
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const tile = document.querySelector('.hw').getBoundingClientRect()
      const box = e => { const r = e.getBoundingClientRect(); return [r.left-tile.left,r.top-tile.top,tile.right-r.right,r.width] }
      const slider = document.querySelector('[role=slider]'), stop = document.querySelector('.hw-chip button')
      return {report:window.report(),slider:box(slider),stop:box(stop),enabled:!stop.hasAttribute('data-blocked'),
        topmost:document.elementFromPoint(stop.getBoundingClientRect().x+4,stop.getBoundingClientRect().y+4)?.closest('button')===stop}
    },{manifest:blind,resources:{cover},footprint:'2x2',env:{width:side,height:side,zoom,active:true}})
    assert.equal(placed.report.status,'ok',JSON.stringify(placed.report))
    assert.deepEqual(placed.slider.slice(0,3),[0,0,0])
    assert.ok(placed.enabled && placed.topmost)
    assert.ok(Math.abs(placed.stop[2]-14*zoom/100)<1 && Math.abs(placed.stop[1]-14*zoom/100)<1, JSON.stringify(placed.stop))
  }
  // Activity rings: a progress arc per goal with round caps, clamped at the goal, beside readings at 4x2; fits at 75%.
  const sensor = value => ({id:'s'+value,label:'S',capability:'sensor.number.v1',report:{value,digits:0},actions:[],availability:'ready',complete:true})
  for (const [footprint,zoom,width,height] of [['2x2',100,152,152],['4x2',75,228,114]]) {
    const rings = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const arcs = [...document.querySelectorAll('svg[data-scene=true] path')]
      return {report:window.report(),caps:arcs.map(a=>a.getAttribute('stroke-linecap')),
        drawn:arcs.map(a=>a.getAttribute('d')?.match(/ A /g)?.length ?? 0),text:document.querySelector('.hw').innerText}
    },{manifest:activity,resources:{steps:sensor(6000),active:sensor(45),water:sensor(0)},footprint,
      env:{width:width,height:height,zoom}})
    assert.equal(rings.report.status,'ok',footprint+' '+JSON.stringify(rings.report))
    // Tracks are full circles (two arc segments). Steps 6000/8000 draws one arc, Active 45/30 a full circle, Water 0 nothing.
    assert.deepEqual(rings.drawn,[2,1,2,2,2],JSON.stringify(rings))
    assert.ok(rings.caps.every(c=>c==='round'))
    if (footprint==='4x2') assert.match(rings.text,/6,?000[\s\S]*45[\s\S]*0/)
  }
  console.log('browser layout proofs passed')
} finally { await browser.close() }
