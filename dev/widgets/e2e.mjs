// Full dev-only CLI -> Studio -> isolated revision -> Display round trip.
// No existing database, browser profile, dev server or paired display is used.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import { createServer } from '../../apps/server/dev/widgets/api.mjs'
import { measure } from '../../apps/server/dev/widgets/measurement.mjs'
import { fixtures } from '../../apps/server/dev/widgets/fixtures.mjs'
import { startDatabase } from './postgres.mjs'
import { buildExamples } from './build-examples.mjs'
import { startClients } from './clients.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = root + 'examples/widgets/dist/'
const evidence = out + 'evidence/'
buildExamples()
mkdirSync(evidence, {recursive:true})
const database = startDatabase()
const catalog = structuredClone(fixtures)
const app = createServer(database.pool,catalog,async revision=>{
  try { return await measure(revision, browser) } catch (e) { console.error(e); throw e }
})
let stop, browser, studio, display
try {
  await app.listen({ host:'127.0.0.1', port:46330 })
  // The media checks press Play, and the lab extension then raises media.playing (HAK-264). Its cover would sit over the
  // Display for every later check, so this run turns the reaction off; the cover layer has its own tests.
  const reactionOff = await app.inject({ method:'PUT', url:'/api/lab/reactions', headers:{ 'x-haku-format':'1' }, payload:{ kind:'media.playing', scope:'integration', reaction:'off' } })
  assert.equal(reactionOff.statusCode,200,reactionOff.body)
  stop = await startClients()
  browser = await chromium.launch({channel: 'chrome'})
  const context = await browser.newContext({viewport:{width:1440,height:900}, serviceWorkers:'block', hasTouch:true,
    deviceScaleFactor:1,locale:'en-GB',timezoneId:'Asia/Singapore'})
  await context.route('**/*', route => {
    if (['http://127.0.0.1:46331','http://127.0.0.1:46332'].includes(new URL(route.request().url()).origin)) return route.continue()
    return route.abort()
  })
  studio = await context.newPage()
  display = await context.newPage()
  const errors = []
  const intents = []
  for (const page of [studio,display]) {
    page.setDefaultTimeout(8000)
    page.on('response',async r=>{if (r.url().endsWith('/revisions') && !r.ok()) console.error((await r.text()).slice(0,450))})
    page.on('pageerror', e => { errors.push(String(e)); console.error(e.message) })
    page.on('request', r => {
      if (r.url().endsWith('/intents')) intents.push({display:page === display,...r.postDataJSON()})
    })
  }
  await studio.goto('http://127.0.0.1:46331/studio/')
  await studio.getByText('Import your first widget').waitFor()
  const upload = studio.locator('input[type=file]')
  const publish = studio.getByRole('button',{name:'Publish to development'})
  const open = studio.getByRole('link',{name:'Open Display'})
  const records = []
  const choose = async (name,option) => {
    const trigger = studio.getByRole('combobox',{name,exact:true})
    if ((await trigger.innerText()).trim() === option) return
    await trigger.click()
    await studio.getByRole('option',{name:option,exact:true}).click()
  }
  const widget = page => page.locator('[data-artifact]')
  // Let the drawer's entrance finish before a capture.
  const settle = dialog => dialog.evaluate(element => Promise.all(element.getAnimations({subtree:true}).map(animation => animation.finished)))
  const read = name => JSON.parse(readFileSync(out + name + '.json','utf8'))
  const importJson = async manifest => {
    await upload.setInputFiles({name:'package.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manifest))})
  }
  async function check(name,alias,resource,size,expected,source) {
    const artifact = source ?? read(name)
    const [imported] = await Promise.all([studio.waitForResponse(r => r.url().endsWith('/packages') && r.request().method() === 'POST'), importJson(artifact)])
    assert.ok(imported.ok(), name+' '+(await imported.text()).slice(0,500))
    await studio.getByRole('button',{name:new RegExp(artifact.key),pressed:true}).waitFor()
    await choose('Footprint',size)
    if (Array.isArray(alias)) for (const [name,option] of alias) await choose(name,option)
    else if (alias) await choose(alias,resource)
    await widget(studio).waitFor()
    if (name === 'longname') await studio.getByLabel('Name',{exact:true}).fill('North conservatory upstairs bedroom')
    if (name === 'readout') await studio.getByLabel('Name',{exact:true}).fill('Hall')
    const [published] = await Promise.all([studio.waitForResponse(r=>r.url().endsWith('/revisions')),publish.click()])
    assert.ok(published.ok(),(await published.text()).slice(0,400))
    const {evidence:proof} = await published.json()
    assert.equal(proof.reports.length,8)
    assert.ok(proof.reports.every(r=>r.status==='ok'))
    await studio.locator('details[data-fit=ok]').waitFor()
    await open.waitFor()
    await display.goto(await open.getAttribute('href'))
    // Either page can show the previous widget for a moment after a publish (the display switches revisions live): wait for
    // both to show the same artifact before reading them (HAK-341).
    let digest
    for (let tries = 0; ; tries++) {
      digest = await widget(display).getAttribute('data-artifact')
      const shown = await widget(studio).getAttribute('data-artifact')
      if (digest === shown || tries >= 30) { assert.equal(digest,shown); break }
      await studio.waitForTimeout(100)
    }
    for (const page of [studio,display]) {
      await widget(page).waitFor()
      await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) })
    }
    const text = await widget(display).innerText()
    if (['light75','dimmer75','compact','week'].includes(name)) {
      assert.equal(await widget(display).locator('article').getAttribute('data-tinted'),'true')
      assert.equal(await widget(studio).locator('article').getAttribute('lang'),'ja-JP')
      assert.equal(await widget(display).evaluate(el=>el.offsetWidth),size.startsWith('2') ? 112 : 232)
    }
    if (!source) assert.equal(digest,readFileSync(out+name+'.json.sha256','utf8').trim())
    assert.equal(text,await widget(studio).innerText())
    assert.match(text,expected)
    const box = async page => widget(page).evaluate(el=>[el.offsetWidth,el.offsetHeight, ...Array.from(el.querySelectorAll('span')).filter(s=>s.offsetHeight).map(s=>[s.offsetWidth,s.offsetHeight])])
    // Segments and marquees can still be settling a frame after fonts load: compare until they agree, up to 2 s.
    for (let tries = 0; ; tries++) {
      const [a, b] = [await box(studio), await box(display)]
      // Whole-pixel widths of the same text can round a pixel apart when it starts at a different sub-pixel offset
      // (Glance 2×2: 85 vs 86 px, HAK-341): allow 1 px per measure, nothing more.
      const near = a.length === b.length && a.flat().every((value, index) => Math.abs(value - b.flat()[index]) <= 1)
      if (near || tries >= 20) { if (!near) assert.deepEqual(a, b); break }
      await display.waitForTimeout(100)
    }
    const inspect = page => widget(page).locator('article').evaluate(n=>({
      ...n.dataset, lang:n.lang, dir:n.dir, unit:n.style.getPropertyValue('--hw-unit'),
      accent:n.style.getPropertyValue('--hw-color'), fontFamily:getComputedStyle(n).fontFamily,
      name:n.getAttribute('aria-label'),
    }))
    const environment = await inspect(display)
    assert.deepEqual(await inspect(studio),environment)
    // A tile is named by its label setting, else its device, else the widget's title (HAK-276), the same on both hosts.
    assert.ok(environment.name?.trim())
    // Pin the capture origin to a device pixel after comparing the original geometry.
    for (const page of [studio,display]) await widget(page).evaluate(el=>{
      const r=el.getBoundingClientRect()
      el.style.translate=(Math.round(r.x)-r.x)+'px '+(Math.round(r.y)-r.y)+'px'
    })
    for (const page of [studio,display]) await widget(page).screenshot({style:'[data-artifact]{background:#101113}',path:evidence+name+'-'+(page===studio?'studio':'display')+'.png'})
    for (const page of [studio,display]) await widget(page).evaluate(el=>el.style.removeProperty('translate'))
    const [left,right] = ['studio','display'].map(host=>PNG.sync.read(readFileSync(evidence+name+'-'+host+'.png')))
    assert.deepEqual([left.width,left.height],[right.width,right.height])
    const pixels = { different:0, maxDelta:0, total:left.width*left.height, meanDelta:0 }
    for(let i=0;i<left.data.length;i+=4){
      const diff = Math.max(...[0,1,2].map(k=>Math.abs(left.data[i+k]-right.data[i+k])))
      if(diff) pixels.different++
      pixels.maxDelta = Math.max(diff,pixels.maxDelta)
      pixels.meanDelta += diff/pixels.total
    }
    const fitting = await widget(display).locator('[data-visible]').evaluateAll(nodes => nodes.map(n=>({...n.dataset})))
    const accessibility = await widget(display).ariaSnapshot()
    assert.equal(await widget(studio).ariaSnapshot(),accessibility)
    const environmentWidth = (await box(display))[0]
    const orientation = new URL(display.url()).searchParams.get('orientation') ?? 'landscape'
    const report = proof.reports[proof.targets.findIndex(t=>t.env.width===environmentWidth && t.env.orientation===orientation && t.variant==='interactive')]
    assert.ok(report)
    records.push({name,digest,size,resource,environment,orientation,pixels,accessibility,report,proofDigest:proof.inputDigest,text,bounds:await box(display),fitting})
    console.log(name, text.replaceAll('\n',' / '))
  }
  const preset = read('light')
  preset.key = 'examples.button'
  preset.layouts = [{footprint:'1x1',root:{arg:'isOn',action:{input:'device',name:'setPower'},label:'Light',value:{ref:'device.isOn'},type:'button',sendValue:true,style:{type:'text',text:'On'}}}]
  await check('button','device','Desk light','1 × 1',/On/,preset)
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),display.getByRole('button',{name:'Light'}).press('Enter')])
  assert.deepEqual(intents.pop().args,{isOn:true})
  await check('climate','zone','Living room','4 × 2',/22\.0\s*°/)
  const previewPlus = await studio.getByRole('button',{name:'Increase Target'}).boundingBox()
  await studio.mouse.move(previewPlus.x+10,previewPlus.y+10)
  await studio.mouse.down()
  await studio.waitForFunction(()=>document.querySelector('output')?.textContent?.includes('22.5'))
  await studio.mouse.up()
  await studio.getByText(/Simulated intent/).waitFor()
  assert.equal(intents.length,0)
  const plus = display.getByRole('button',{name:'Increase Target'})
  const minus = display.getByRole('button',{name:'Decrease Target'})
  const controlBox = await plus.boundingBox()
  await display.mouse.move(controlBox.x+10,controlBox.y+10)
  await display.mouse.down()
  await display.waitForFunction(()=>document.querySelector('output')?.textContent?.includes('22.5'))
  assert.equal(intents.length,0)
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),display.mouse.up()])
  await display.locator('.hw-stepper[data-pending=false]').waitFor()
  // Steppers send after a short settle (HAK-348), so wait for the intent before counting what the hold sends.
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),minus.press('Enter')])
  await display.waitForFunction(()=>document.querySelector('output')?.textContent?.includes('22') && !document.querySelector('output')?.textContent?.includes('22.5'))
  // Holding the tile still opens the host-drawn drawer (ADR-039) and sends nothing; Escape closes it.
  const tile = await widget(display).locator('.hw').first().boundingBox()
  const held = intents.length
  await display.mouse.move(tile.x+24,tile.y+tile.height-20)
  await display.mouse.down()
  const climateDrawer = display.getByRole('dialog')
  await climateDrawer.waitFor()
  await display.mouse.up()
  assert.equal(intents.length,held)
  for (const name of ['Power','Increase Target']) await climateDrawer.getByRole(name==='Power' ? 'switch' : 'button',{name,exact:true}).waitFor()
  await climateDrawer.getByRole('radiogroup',{name:'Mode',exact:true}).waitFor()
  await settle(climateDrawer)
  await display.screenshot({path:evidence+'drawer-climate-display.png'})
  await display.keyboard.press('Escape')
  await climateDrawer.waitFor({state:'hidden'})
  // Switches and Light (HAK-291): v2's lit tile, declared by the layout and painted by the host.
  const tileOf = page => widget(page).locator('article.hw').first()
  await check('switch','control','Coffee machine','2 × 1',/Switch[\s\S]*Off/)
  assert.equal(await tileOf(display).getAttribute('data-lit'),null)
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),widget(display).getByRole('switch',{name:'Switch'}).click()])
  assert.deepEqual(intents.at(-1).args,{isOn:true})
  await widget(display).locator('article.hw[data-lit="on"]').waitFor()
  await widget(display).getByText('On',{exact:true}).waitFor()
  await display.screenshot({path:evidence+'switch-lit-display.png'})
  // A group with two of its four lights on is half lit and counts them; its drawer switches one member.
  await check('switchgroup','control','Downstairs','2 × 2',/of/,{...read('switch'),key:'examples.switchgroup'})
  assert.equal(await tileOf(display).getAttribute('data-lit'),'mixed')
  const groupTile = await tileOf(display).boundingBox()
  await display.mouse.move(groupTile.x+groupTile.width/2,groupTile.y+groupTile.height/2)
  await display.mouse.down()
  const members = display.getByRole('dialog')
  await members.waitFor()
  await display.mouse.up()
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),members.getByRole('switch',{name:'Dining',exact:true}).click()])
  assert.deepEqual(intents.at(-1),{...intents.at(-1),action:'setMemberPower',args:{member:'dining',isOn:true}})
  await members.getByRole('switch',{name:'Dining',exact:true,checked:true}).waitFor()
  await display.keyboard.press('Escape')
  await members.waitFor({state:'hidden'})
  // The icon switch keeps its surface and lights its chip.
  await check('iconswitch','control','Coffee machine','1 × 1',/.*/,{...read('icon-switch'),key:'examples.iconswitch'})
  assert.equal(await tileOf(display).getAttribute('data-lit'),null)
  assert.equal(await widget(display).locator('.hw-disc').getAttribute('data-lit'),'true')
  // Light: lit in its own warmth while on, the whole tile a brightness slider whose tap switches power.
  await check('lamp','light','Reading lamp','4 × 2',/64/)
  assert.equal(await tileOf(display).getAttribute('data-lit'),'level')
  assert.match(await tileOf(display).evaluate(el=>el.style.getPropertyValue('--hw-lit-key')),/^oklch\(/)
  await display.screenshot({path:evidence+'lamp-lit-display.png'})
  // Slider and Warmth (HAK-292): the whole tile is the track. Arrow keys step it; Warmth paints its range warm to cool.
  await check('slider','control','Ceiling fan','4 × 1',/64\s*%/)
  const level = widget(display).getByRole('slider',{name:'Level'})
  let sentBefore = intents.length
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),level.press('ArrowRight')])
  assert.deepEqual(intents.slice(sentBefore).map(intent=>[intent.action,intent.args]),[['setLevel',{level:65}]])
  await display.screenshot({path:evidence+'slider-display.png'})
  await check('warmth','light','Living room','4 × 1',/3,000\s*K/)
  const warmthTrack = widget(display).getByRole('slider',{name:'Warmth'})
  assert.equal(await warmthTrack.getAttribute('data-gradient'),'warmth')
  assert.match(await warmthTrack.evaluate(el=>el.style.getPropertyValue('--hw-range-gradient')),/^linear-gradient\(var\(--hw-range-to, to right\), oklch/)
  sentBefore = intents.length
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),warmthTrack.press('ArrowRight')])
  // Steps count from the light's own minimum (2202 K), as in v2: 3000 K + 50 snaps to 3052 K.
  assert.deepEqual(intents.slice(sentBefore).map(intent=>[intent.action,intent.args]),[['setWarmth',{kelvin:3052}]])
  await display.screenshot({path:evidence+'warmth-display.png'})
  // Stepper and Button (HAK-293): v2's surface stepper steps in the number's own step; a button presses once.
  await check('stepper','control','Target humidity','2 × 2',/45/)
  sentBefore = intents.length
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),widget(display).getByRole('button',{name:'Increase Stepper'}).click()])
  assert.deepEqual(intents.slice(sentBefore).map(intent=>[intent.action,intent.args]),[['setValue',{value:50}]])
  await display.screenshot({path:evidence+'stepper-display.png'})
  await check('scene','control','Movie night','2 × 1',/Button/,read('button'))
  sentBefore = intents.length
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),widget(display).getByRole('button',{name:'Button'}).click()])
  assert.deepEqual(intents.slice(sentBefore).map(intent=>[intent.action,intent.args]),[['press',{}]])
  // Segmented Control (HAK-294): the first five speeds as segments, named and drawn as the device says; a tap sends that speed and
  // lights it. Every speed is in the drawer, which a long press opens straight on its list.
  await check('segmented-control','control','Fan speed','4 × 1',/Low/)
  const speeds = widget(display).getByRole('radiogroup',{name:'Segmented Control',exact:true})
  assert.deepEqual(await speeds.getByRole('radio').evaluateAll(radios=>radios.map(r=>r.getAttribute('aria-label') ?? r.textContent)),
    ['Off','Low','Medium','High','Boost'])
  assert.equal(await speeds.getByRole('radio',{checked:true}).getAttribute('aria-label') ?? await speeds.getByRole('radio',{checked:true}).textContent(),'Low')
  const sent = intents.length
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),speeds.getByRole('radio',{name:'High'}).click()])
  assert.deepEqual(intents.slice(sent).map(intent=>[intent.action,intent.args]),[['setMode',{mode:'high'}]])
  await speeds.getByRole('radio',{name:'High',checked:true}).waitFor()
  await speeds.getByRole('radio',{name:'High'}).press('ArrowRight')
  assert.ok(await speeds.getByRole('radio',{name:'Boost'}).evaluate(element=>element===document.activeElement))
  await display.screenshot({path:evidence+'segmented-control-display.png'})
  const segmentsTile = await widget(display).locator('.hw').first().boundingBox()
  const beforeHold = intents.length
  await display.mouse.move(segmentsTile.x+segmentsTile.width/2,segmentsTile.y+segmentsTile.height/2)
  await display.mouse.down()
  const segmentsDrawer = display.getByRole('dialog')
  await segmentsDrawer.waitFor()
  await display.mouse.up()
  assert.equal(intents.length,beforeHold)
  await Promise.all([display.waitForResponse(r=>r.url().endsWith('/intents') && r.ok()),segmentsDrawer.getByRole('radio',{name:'Sleep'}).click()])
  assert.deepEqual(intents.at(-1).args,{mode:'sleep'})
  await display.keyboard.press('Escape')
  await segmentsDrawer.waitFor({state:'hidden'})
  // Sleep is past the tile's five, so no segment is lit.
  assert.equal(await speeds.getByRole('radio',{checked:true}).count(),0)
  await check('large','zone','Living room','4 × 4',/auto/i,{...read('climate'),key:'examples.large'})
  await display.getByRole('button',{name:'Increase Fan mode'}).click()
  await widget(display).getByText(/^low$/i).waitFor()
  await display.getByRole('button',{name:'Heat',exact:true}).click()
  await display.getByText(/Heating/i).waitFor()
  await check('longname','zone','Climate reference','4 × 2',/North/,{...read('climate'),key:'examples.longname'})
  await check('capacity','zone','Storage limit','4 × 2',/50\s*GB/)
  await plus.click()
  await display.getByText(/55\s*GB/).waitFor()
  await choose('zoom','75%')
  for(const [key,resource,match] of [['limit','At maximum',/86(?:\.0)?\s*°F/],['missingtarget','Missing target',/—/]]) {
    await check(key,'zone',resource,'4 × 2',match,{...read('climate'),key:'examples.'+key})
    assert.equal(await plus.getAttribute('aria-disabled'),'true')
  }
  await choose('zoom','100%')
  const adjustmentIntents = intents.splice(0)
  const invalid = read('readout')
  invalid.layouts[0].root.value.ref = 'sensor.wrong'
  await importJson(invalid)
  await studio.getByRole('alert').filter({hasText:'FIELD_MISSING'}).waitFor()
  await importJson({...read('readout'),formatVersion:2})
  await studio.getByRole('alert').filter({hasText:'WIDGET_FORMAT_UNSUPPORTED'}).waitFor()
  await check('readout','sensor','Room temperature','2 × 1',/22\.8/)
  assert.match(await widget(studio).innerText(),/Hall/i)
  await display.reload()
  await display.getByText(/Hall/i).waitFor()
  const meter = JSON.parse(JSON.stringify(read('readout'),(k,v)=>k==='ref' ? v.replace(/^sensor[.]/,'probe.') : v))
  meter.inputs = {probe:meter.inputs.sensor}
  // Its preview samples follow the input's new name (doc 30).
  for (const {preview} of [meter,...meter.presets ?? []]) if (preview?.reports) preview.reports = {probe:preview.reports.sensor}
  const invalidFit = read('readout')
  invalidFit.key = 'examples.impossible'
  invalidFit.layouts[0].root.modifiers = [{op:'frame',width:500}]
  await importJson(invalidFit)
  await studio.getByRole('button',{name:/examples.impossible/,pressed:true}).waitFor()
  await choose('Footprint','1 × 1')
  await choose('sensor','Room temperature')
  await studio.locator('details[data-fit=REQUIRED_OVERFLOW]').waitFor()
  const [blocked] = await Promise.all([studio.waitForResponse(r=>r.url().endsWith('/revisions')),publish.click()])
  assert.equal((await blocked.json()).code,'REQUIRED_OVERFLOW')
  await display.reload()
  await display.getByText(/Hall/i).waitFor()
  await check('renamed','probe','Freezing','1 × 1',/^0/,{...meter,key:'another.meter'})
  assert.equal(intents.length,0)
  await check('light','device','Desk light','2 × 2',/64/)
  await studio.getByRole('slider').press('ArrowRight')
  await studio.getByText(/Simulated intent/).waitFor()
  assert.equal(intents.length,0)
  const slider = display.getByRole('slider')
  await slider.press('ArrowRight')
  await display.locator('[aria-valuenow="65"]').waitFor()
  await display.reload()
  await display.locator('[aria-valuenow="65"]').waitFor()
  await check('dimmer','device','Panel brightness','2 × 2',/64/)
  const other = JSON.parse(JSON.stringify(read('dimmer'),(key,value)=>{
    if (key==='input' && value==='device') return 'actuator'
    return key==='ref' ? value.replace(/^device[.]/,'actuator.') : value
  }))
  other.inputs = {actuator:other.inputs.device}
  if (other.preview?.reports) other.preview.reports = {actuator:other.preview.reports.device}
  await check('other','actuator','Panel brightness','2 × 2',/64/,{...other,key:'another.control'})
  assert.deepEqual(records.at(-2).bounds,records.at(-1).bounds)
  assert.equal(records.at(-2).accessibility,records.at(-1).accessibility)
  await slider.press('ArrowRight')
  await display.locator('[aria-valuenow="65"]').waitFor()
  assert.deepEqual(intents.map(i=>[i.display,i.action,i.args.level]),[[true,'setLevel',65],[true,'setLevel',65]])
  await check('calendar','schedule','Four days','4 × 2',/Design review/)
  await studio.locator('details[data-fit] summary').click()
  await studio.screenshot({path:evidence+'editor.png'})
  const overview = await context.newPage()
  await overview.goto('http://127.0.0.1:46331/studio/?dashboard')
  await overview.getByText(/8 measured targets/).waitFor()
  assert.equal(await widget(overview).innerText(),await widget(display).innerText())
  await overview.close()
  await check('tasks','schedule','Tasks','4 × 2',/\S/)
  await check('power','device','Power only','1 × 1',/.*/,{...read('light'),key:'examples.power'})
  await display.getByRole('switch').tap()
  await display.locator('[aria-checked="true"]').waitFor()
  await display.route('**/api/lab/handshake',route=>route.abort())
  await display.reload()
  await display.getByText(/Offline/).waitFor()
  assert.equal(await display.getByRole('switch').isDisabled(),true)
  const countBefore = intents.length
  await display.unroute('**/api/lab/handshake')
  await display.evaluate(()=>window.dispatchEvent(new Event('online')))
  await display.getByText(/Simulated data/).waitFor()
  assert.equal(await display.getByRole('switch').isEnabled(),true)
  assert.equal(intents.length,countBefore)
  await choose('zoom','75%')
  await choose('theme','tinted')
  await choose('locale','ja-JP')
  await check('light75','device','Desk light','2 × 2',/65/,{...read('light'),key:'examples.narrow'})
  const sliderBox = await slider.boundingBox()
  assert.ok(sliderBox.width >= 44 && sliderBox.height >= 44)
  const nextSend = () => display.waitForResponse(r => r.url().endsWith('/intents') && r.ok())
  await Promise.all([nextSend(), slider.click()])
  assert.equal(intents.at(-1).action,'setPower')
  await display.mouse.move(sliderBox.x + 5, sliderBox.y + 10)
  await display.mouse.down()
  await Promise.all([nextSend(), display.mouse.move(sliderBox.x + 5,sliderBox.y + 10 + sliderBox.height * 0.25)])
  await display.mouse.up()
  await display.locator('[data-pending="false"][role=slider]').waitFor()
  assert.ok(Math.abs(Number(await slider.getAttribute('aria-valuenow'))-40)<=1)
  await Promise.all([nextSend(), slider.press('Home')])
  await display.locator('[aria-valuenow="0"][data-pending="false"]').waitFor()
  await check('dimmer75','device','Panel brightness','2 × 2',/65/,{...read('dimmer'),key:'examples.panel'})
  const color = () => widget(display).locator('article').evaluate(n=>n.style.getPropertyValue('--hw-color').trim())
  const originalUrl = display.url()
  assert.equal(await color(),'#28C697')
  await display.goto(originalUrl+'&key=iris&power=low')
  assert.equal(await color(),'#28C697') // URL cannot override the measured appearance.
  await choose('key','iris')
  await choose('power','low')
  await check('iris','device','Panel brightness','2 × 2',/65/,{...read('dimmer'),key:'examples.iris'})
  assert.equal(await color(),'#C8A2FF')
  assert.equal(await widget(display).locator('article').getAttribute('data-quiet'),'true')
  await choose('key','jade')
  await choose('power','normal')
  await check('jade','device','Panel brightness','2 × 2',/65/,{...read('dimmer'),key:'examples.jade'})
  assert.equal(await color(),'#28C697')
  await check('compact','schedule','One day','2 × 2',/Design review/,{...read('calendar'),key:'examples.compact'})
  await check('week','schedule','Four days','4 × 4',/街の図書館/,{...read('calendar'),key:'examples.week'})
  await choose('zoom','100%')
  await choose('theme','light')
  await choose('locale','en-GB')
  for (const [key,resource,expected] of [
    ['empty','Empty calendar',/No upcoming events/],['partial','Incomplete coverage',/More items|Coverage incomplete/],
    // Calendar inputs are optional (HAK-353) and optional inputs never fade the tile (L8): stale coverage reads as partial.
    ['stale','Stale events',/More items|Coverage incomplete/],['absent','Unavailable schedule',/Unavailable/],
    ['night','Midnight and all day',/All day/i],
  ]) await check(key,'schedule',resource,'4 × 2',expected,{...read('calendar'),key:'examples.'+key})
  for (const [key,resource,expected] of [
    ['negative','Freezer',/-18.3/],['stalevalue','Stale temperature',/Stale, updated \d{2}:\d{2}/],
    ['missing','Disconnected sensor',/—/],['count','Count',/^12(?:[.]0)?$/],
  ]) await check(key,'sensor',resource,'1 × 1',expected,{...read('readout'),key:'examples.'+key})
  // Doc 27: stale and unavailable required inputs fade the tile and are spoken; healthy tiles never fade.
  const faded = name => records.find(r=>r.name===name).environment.faded
  // Required inputs fade the tile; the optional calendar input never does, its list says so instead (L8).
  for (const name of ['stalevalue','missing']) assert.equal(faded(name),'true',name)
  for (const name of ['stale','absent','empty','negative','count']) assert.equal(faded(name),'false',name)
  // Hold the first command until both the draft and the reported value can be observed.
  const panel = catalog.find(r=>r.id==='dimmer')
  for (const send of ['release','continuous']) for (const feedback of ['confirmed','optimistic']) {
    const variant = read('dimmer')
    variant.key = 'examples.'+send+feedback
    variant.layouts.find(l=>l.footprint==='2x2').root.policy = {send,feedback}
    await check(send+feedback,'device','Panel brightness','2 × 2',/Panel/,variant)
    const before = intents.length
    const initial = Number(await slider.getAttribute('aria-valuenow'))
    const next = initial===50 ? 75 : 50
    const {x,y,width} = await slider.boundingBox()
    const drag = async () => {
      await display.mouse.move(x+5,y+10)
      await display.mouse.down()
      await display.mouse.move(x+width*next/100,y+10)
    }
    if (send==='release') {
      await drag()
      await slider.dispatchEvent('pointercancel')
      await display.mouse.up()
      assert.equal(intents.length,before)
      assert.equal(Number(await slider.getAttribute('aria-valuenow')),initial)
    }
    const held = Promise.withResolvers()
    await display.route('**/api/lab/intents', route => held.resolve(route), {times:1})
    await drag()
    assert.equal(Number(await slider.getAttribute('aria-valuenow')),next)
    if (send==='release') assert.equal(intents.length,before)
    else await slider.and(display.locator('[data-pending=true]')).waitFor()
    await display.mouse.up()
    await display.locator('[data-pending=true]').waitFor()
    // A dropped slider holds where it was let go until the device reports, whatever the feedback (HAK-348).
    assert.equal(Number(await slider.getAttribute('aria-valuenow')),next)
    await (await held.promise).continue()
    await display.locator('[data-pending=false][aria-valuenow="'+next+'"]').waitFor()
    assert.equal(intents.length,before+1)
  }
  const box = await slider.boundingBox()
  await display.mouse.move(box.x+5,box.y+10)
  await display.mouse.down()
  const grants = panel.actions
  panel.actions = []
  await display.mouse.move(box.x+box.width/3,box.y+10)
  await display.getByText(/Command unavailable/).waitFor()
  await display.mouse.up()
  assert.equal(await slider.getAttribute('aria-disabled'),'true')
  const deniedCount = intents.length
  panel.actions = grants
  await display.evaluate(()=>window.dispatchEvent(new Event('online')))
  await display.locator('[aria-disabled=false][aria-valuenow="75"]').waitFor()
  assert.equal(intents.length,deniedCount)
  await choose('locale','en-GB')
  await choose('zoom','75%')
  await check('media','player','Media playing','4 × 2',/Night Drive/)
  const openMore = async page => {
    const trigger = widget(page).getByRole('button',{name:/^More settings for /})
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.getByRole('switch',{name:'Shuffle',exact:true}).waitFor()
    await dialog.getByRole('radiogroup',{name:'Repeat',exact:true}).waitFor()
    return {trigger,dialog}
  }
  const closeMore = async ({trigger,dialog}) => {
    await dialog.getByRole('button',{name:'Close',exact:true}).press('Enter')
    await dialog.waitFor({state:'hidden'})
    assert.ok(await trigger.evaluate(element=>element===document.activeElement))
  }
  for (const page of [studio,display]) {
    for (const name of ['Previous','Pause','Next']) {
      await widget(page).getByRole('button',{name,exact:true}).waitFor()
    }
    // The 4×2 bar only shows where the track is; seeking lives on the larger sizes' bar, as v2.
    assert.equal(await widget(page).getByRole('slider').count(),0)
    await widget(page).getByRole('progressbar',{name:'Progress',exact:true}).waitFor()
    await closeMore(await openMore(page))
  }
  const mediaMore = await openMore(display)
  await settle(mediaMore.dialog)
  await display.screenshot({path:evidence+'drawer-media-display.png'})
  const shuffle = mediaMore.dialog.getByRole('switch',{name:'Shuffle',exact:true})
  assert.equal(await shuffle.getAttribute('aria-checked'),'false')
  await Promise.all([nextSend(),shuffle.press('Space')])
  await mediaMore.dialog.getByRole('switch',{name:'Shuffle',exact:true,checked:true}).waitFor()
  const all = mediaMore.dialog.getByRole('radio',{name:'All',exact:true})
  await Promise.all([nextSend(),all.click()])
  await mediaMore.dialog.getByRole('radio',{name:'All',exact:true,checked:true}).waitFor()
  // The thumb drags along the track, as in v2: from All to One, lifting over One chooses it, once.
  const from = await all.boundingBox()
  const to = await mediaMore.dialog.getByRole('radio',{name:'One',exact:true}).boundingBox()
  const dragged = intents.length
  await display.mouse.move(from.x+from.width/2,from.y+from.height/2)
  await display.mouse.down()
  await display.mouse.move(from.x+from.width/2+12,from.y+from.height/2,{steps:3})
  await display.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:6})
  await Promise.all([nextSend(),display.mouse.up()])
  await mediaMore.dialog.getByRole('radio',{name:'One',exact:true,checked:true}).waitFor()
  assert.equal(intents.length,dragged+1)
  await closeMore(mediaMore)
  const pause = display.getByRole('button',{name:'Pause',exact:true})
  await Promise.all([nextSend(),pause.tap()])
  await display.getByRole('button',{name:'Play',exact:true}).waitFor()
  await Promise.all([nextSend(),display.getByRole('button',{name:'Play',exact:true}).press('Enter')])
  await pause.waitFor()
  // At 4×4 the bar scrubs: a drag or the arrow keys seek. Without timing, or a player that can't seek, it only shows.
  await check('seek','player','Media playing','4 × 4',/Night Drive/,{...read('media'),key:'examples.seek'})
  const scrub = widget(display).getByRole('slider',{name:'Playback position',exact:true})
  await Promise.all([nextSend(),scrub.press('ArrowRight')])
  assert.equal(intents.at(-1).action,'seek')
  for(const [key,label,size] of [['artwork','Media artwork','4 × 2'],['delayed','Media delayed timing','4 × 4'],['noseek','Media without seek','4 × 4']]) {
    await check(key,'player',label,size,/Night Drive/,{...read('media'),key:'examples.'+key})
    if(key==='artwork') for (const page of [studio,display]) {
      assert.ok(await widget(page).getByRole('img',{name:'Cover artwork',exact:true}).evaluate(el=>el.complete && el.naturalWidth>0))
    }
    else {
      assert.equal(await widget(display).getByRole('slider').count(),0)
      await widget(display).getByRole('progressbar',{name:'Playback position',exact:true}).waitFor()
    }
  }
  const fiveTargets = {
    ...preset,key:'examples.five-targets',layouts:[{footprint:'4x2',padding:4,root:{
      type:'grid',gap:0,rows:[{kind:'flex',weight:1}],columns:Array.from({length:5},()=>({kind:'fixed',size:44/0.75})),
      cells:Array.from({length:5},(_,index)=>({row:1,column:index+1,rowSpan:1,columnSpan:1,child:{
        type:'row',arrange:{align:'center',justify:'center',gap:0,fill:true},children:[{
          ...preset.layouts[0].root,label:'Target '+(index+1),
        }],
      }})),
    }}],
  }
  await check('five-targets','device','Desk light','4 × 2',/On/,fiveTargets)
  const targetBoxes = await widget(display).getByRole('button',{name:/^Target \d$/})
    .evaluateAll(buttons=>buttons.map(button=>{
      const rect = button.getBoundingClientRect()
      const hitArea = getComputedStyle(button,'::before')
      const width = parseFloat(hitArea.width), height = parseFloat(hitArea.height)
      const center = rect.left+rect.width/2
      return {width,height,left:center-width/2,right:center+width/2}
    }))
  assert.equal(targetBoxes.length,5)
  assert.ok(targetBoxes.every(({width,height})=>width>=44 && height>=44))
  assert.ok(targetBoxes.slice(1).every((box,index)=>box.left>=targetBoxes[index].right))
  for (const [id,kind,alias,resource,size] of [
    ['one','light','device','Desk light','1 × 2'],['two','light','device','Desk light','2 × 1'],
    ['four','light','device','Desk light','4 × 1'],['wide','light','device','Desk light','4 × 2'],
    ['number','readout','sensor','Room temperature','2 × 2'],
    ['chip','climate','zone','Climate reference','2 × 1'],['room','climate','zone','Climate reference','2 × 2'],
    ['tall','calendar','schedule','Calendar Round 3','4 × 6'],['long','calendar','schedule','Calendar long title','4 × 2']
  ]) await check(id,alias,resource,size,/./,{...read(kind),key:'examples.'+id})
  // Calendar Round 3 views (doc 25): each publishes with measured evidence and matches between Studio and Display.
  for (const [id,kind,size,expected] of [
    ['month2','month','2 × 2',/12/],['month4','month','4 × 4',/Field Course A/],['month6','month','6 × 4',/Field Course A/],
    ['twomonths','two-months','4 × 2',/January/i],['upnextmonth','up-next-month','4 × 2',/New Event/],
    ['threedays','three-days','4 × 2',/Standup/],['week4','week','4 × 2',/Haircut/],['week6','week','6 × 2',/Haircut/],
  ]) await check(id,'calendar','Calendar Round 3',size,expected,{...read(kind),key:'examples.'+id})
  const representatives = [
      ['readout','sensor','Room temperature','2 × 1'],
      ['light','device','Desk light','2 × 2'],
      ['calendar','schedule','Calendar Round 3','4 × 2'],
      ['climate','zone','Climate reference','4 × 2'],
      ['media','player','Media playing','4 × 2'],
    ]
  // The five reference charts (Widget Framework doc 17) against lab history, with what each must say.
  const charts = [
    ['trend','room','Living room','4 × 2',/24 °C/,'Living room, last 6 hours, latest 22.8°C, low 20.4°C, high 24.1°C, 40 minutes unknown.'],
    ['trend','room','Living room','2 × 2',/24 °C/,'Living room, last 6 hours, latest 22.8°C, low 20.4°C, high 24.1°C, 40 minutes unknown.'],
    ['compare',[['inside','Living room'],['outside','Outside']],'','4 × 2',/Inside 22\.8 °C/i,'Living room, last 6 hours, Inside latest 22.8°C (40 minutes unknown), Outside latest 26.5°C (one hour unknown).'],
    ['energy','meter','Energy','4 × 2',/kWh/,/^Energy, last 24 hours, 16\.7 kWh known, current period partial, one hour unknown\.$/],
    ['door','door','Front door','4 × 1',/:/,'Front door, last 6 hours, 2 confirmed openings, still open at 10:09, one hour unknown.'],
    ['contributions','git','Contributions','4 × 2',/.*/,/^Contributions, /],
    ['glance','room','Living room','2 × 2',/22\.8[\s\S]*20\.4[\s\S]*24\.1/,'Living room, last 6 hours, latest 22.8°C, low 20.4°C, high 24.1°C, 40 minutes unknown.'],
  ]
  const chartFacts = async (page) => widget(page).locator('.hw-chart').evaluate(el=>({
    description:el.getAttribute('aria-label'), overflow:el.dataset.overflow ?? null, rects:el.querySelectorAll('rect').length,
    paths:[...el.querySelectorAll('path')].map(p=>p.getAttribute('d')).join(' '),
  }))
  for (const theme of ['dark','light','tinted']) for (const zoom of [100,75]) {
    await choose('theme',theme)
    await choose('orientation',zoom===75?'portrait':'landscape')
    await choose('power',theme==='tinted' && zoom===75?'low':'normal')
    await choose('zoom',zoom+'%')
    for (const [kind,alias,resource,size] of representatives) {
      const id = kind+theme+zoom
      await check(id,alias,resource,size,/./,{...read(kind),key:'review.'+id})
    }
    for (const [kind,alias,resource,size,text,description] of charts) {
      const id = kind+size[0]+theme+zoom
      await check(id,alias,resource,size,text,{...read(kind),key:'review.'+id})
      const facts = await chartFacts(display)
      assert.deepEqual(await chartFacts(studio),facts,id+' draws the same chart in Studio and Display')
      assert.equal(facts.overflow,null,id+' fits')
      assert.doesNotMatch(facts.paths,/NaN|Infinity/)
      if (typeof description === 'string') assert.equal(facts.description,description,id)
      else assert.match(facts.description,description,id)
    }
  }
  await choose('font','mono')
  await choose('locale','ja-JP')
  for (const [kind,alias,resource,size] of representatives) {
    const id = kind+'alternate'
    await check(id,alias,resource,size,/./,{...read(kind),key:'review.'+id})
  }
  for (const profile of [
    {name:'watch100',theme:'dark',zoom:100,orientation:'landscape',power:'normal'},
    {name:'watch75',theme:'tinted',zoom:75,orientation:'portrait',power:'low'},
  ]) {
    await choose('theme',profile.theme)
    await choose('orientation',profile.orientation)
    await choose('power',profile.power)
    await choose('zoom',profile.zoom+'%')
    await check(profile.name,'','','4 × 4',/.*/,{...read('watch'),key:'review.'+profile.name})
    for (const page of [studio,display]) {
    const scene = widget(page).locator('svg[data-scene=true]').first()
    await scene.waitFor()
    const geometry = await scene.evaluate(svg => ({
      bounds:[svg.getBoundingClientRect().width,svg.getBoundingClientRect().height],
      lines:[...svg.querySelectorAll('line')].map(n=>({
        points:[n.x1.baseVal.value,n.y1.baseVal.value,n.x2.baseVal.value,n.y2.baseVal.value],
        rotation:n.parentElement?.getAttribute('transform') ?? '',
      })),
      values:[...svg.querySelectorAll('*')].flatMap(n=>[...n.attributes].map(a=>a.value)).join(' '),
    }))
    assert.ok(geometry.bounds.every(Number.isFinite) && geometry.bounds.every(v=>v>0))
    assert.doesNotMatch(geometry.values,/NaN|Infinity/)
    assert.equal(geometry.lines.length,62)
    const angle = transform => {
      const values = transform.match(/matrix\(([^)]+)\)/)?.[1].split(/[ ,]+/).map(Number)
      assert.equal(values?.length,6)
      return (Math.atan2(values[1],values[0])*180/Math.PI+360)%360
    }
    const hour = geometry.lines.find(({points})=>points[0]===50&&points[1]===50&&points[2]===50&&points[3]===28)
    const minute = geometry.lines.find(({points})=>points[0]===50&&points[1]===50&&points[2]===50&&points[3]===14)
    assert.ok(hour && Math.abs(angle(hour.rotation)-304.5)<0.001)
    assert.ok(minute && Math.abs(angle(minute.rotation)-54)<0.001)
    assert.match(await widget(page).ariaSnapshot(),/10:09/)
    const caption = widget(page).getByText('10:09',{exact:true})
    await caption.waitFor()
    const captionBounds = await caption.evaluate(node=>{
      const text=node.getBoundingClientRect(), article=node.closest('article')?.getBoundingClientRect()
      const style=getComputedStyle(node)
      return {visible:style.visibility!=='hidden'&&style.display!=='none'&&Number(style.opacity)>0,
        text:[text.left,text.top,text.right,text.bottom],article:article&&[article.left,article.top,article.right,article.bottom]}
    })
    assert.ok(captionBounds.visible && captionBounds.article)
    assert.ok(captionBounds.text[2]>captionBounds.text[0]&&captionBounds.text[3]>captionBounds.text[1])
    assert.ok(captionBounds.text[0]>=captionBounds.article[0]&&captionBounds.text[1]>=captionBounds.article[1])
    assert.ok(captionBounds.text[2]<=captionBounds.article[2]&&captionBounds.text[3]<=captionBounds.article[3])
    }
  }
  // Blind's reported cover is separate from the draft and command target. The
  // scene dimensions differ by footprint, so assert geometry in viewBox units.
  await choose('theme','dark')
  await choose('orientation','landscape')
  await choose('zoom','100%')
  await check('blind-confirmed','cover','Blind confirmed','2 × 2',/30%/,{...read('blind'),key:'examples.blind-confirmed'})
  const blindSlider = display.getByRole('slider',{name:'Open percentage',exact:true})
  const blindScene = widget(display).locator('svg[data-scene=true]').first()
  const blindGeometry = () => blindScene.evaluate(svg => {
    const height = Number(svg.viewBox.baseVal.height)
    const group = svg.querySelector('g[clip-path] g[clip-path]')
    const clipId = group?.getAttribute('clip-path')?.match(/#([^\)]+)/)?.[1]
    const clip = clipId ? svg.querySelector('defs clipPath[id="'+CSS.escape(clipId)+'"] rect') : null
    const line = svg.querySelector('line')
    return {height,clipHeight:clip ? Number(clip.getAttribute('height')) : null,
      y1:line ? Number(line.getAttribute('y1')) : null,y2:line ? Number(line.getAttribute('y2')) : null}
  })
  await blindSlider.waitFor()
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  let blind = await blindGeometry()
  assert.ok(blind.height > 0)
  assert.ok(Math.abs(blind.clipHeight/blind.height-.7)<.001)
  assert.equal(blind.y1,null)
  // A stationary tap on an absolute range submits the value at that point.
  const tapBox=await blindSlider.boundingBox()
  const tapIntent=nextSend()
  await display.mouse.move(tapBox.x+tapBox.width/2,tapBox.y+tapBox.height*.7)
  await display.mouse.down()
  await display.mouse.up()
  const tapResponse=await tapIntent
  assert.equal(tapResponse.request().postDataJSON().args.position,30)
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  const blindBox = await blindSlider.boundingBox()
  const heldBlindIntent = Promise.withResolvers()
  await display.route('**/api/lab/intents', route => heldBlindIntent.resolve(route), {times:1})
  await display.mouse.move(blindBox.x+blindBox.width/2,blindBox.y+blindBox.height*.5)
  await display.mouse.down()
  await display.mouse.move(blindBox.x+blindBox.width/2,blindBox.y+blindBox.height*.2)
  await display.waitForFunction(() => {
    const svg=document.querySelector('[data-artifact] svg[data-scene=true]')
    const height=Number(svg?.viewBox.baseVal.height), line=svg?.querySelector('line')
    return !!line && Number(line.getAttribute('y1'))/height > .195 && Number(line.getAttribute('y1'))/height < .205
  })
  assert.equal(await blindSlider.getAttribute('aria-valuenow'),'80')
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  blind = await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.7)<.001)
  assert.ok(Math.abs(blind.y1/blind.height-.2)<.005 && Math.abs(blind.y2/blind.height-.2)<.005)
  await blindScene.screenshot({path:evidence+'blind-draft-display.png'})
  await display.mouse.up()
  const blindRequest = await heldBlindIntent.promise
  assert.equal(blindRequest.request().postDataJSON().args.position,80)
  await display.waitForFunction(() => {
    const slider=document.querySelector('[role=slider][aria-label="Open percentage"]')
    // A dropped slider holds where it was let go until the device reports (control.tsx); the scene still draws the blind where it is.
    return slider?.getAttribute('aria-valuenow')==='80' && slider.dataset.pending==='true'
  })
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  blind = await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.7)<.001)
  assert.ok(Math.abs(blind.y1/blind.height-.2)<.005)
  await blindRequest.continue()
  await display.waitForFunction(() => {
    const slider=document.querySelector('[role=slider][aria-label="Open percentage"]')
    return slider?.getAttribute('aria-valuenow')==='80' && slider.dataset.pending==='false'
  })
  await display.locator('.hw-value').getByText('80%',{exact:true}).waitFor()
  blind = await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.2)<.005)
  assert.equal(blind.y1,null)
  await check('blind-tall','cover','Blind confirmed','2 × 4',/80%/,{...read('blind'),key:'examples.blind-tall'})
  blind = await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.2)<.005)
  // A moving cover exposes its separately granted Stop action. A rejected grant
  // stays disabled even when the report says the cover is moving.
  await check('blind-moving','cover','Blind','2 × 2',/30%/,{...read('blind'),key:'examples.blind-moving'})
  const movingSlider=display.getByRole('slider',{name:'Open percentage',exact:true})
  const movingBox=await movingSlider.boundingBox()
  await display.mouse.move(movingBox.x+movingBox.width/2,movingBox.y+movingBox.height*.5)
  await display.mouse.down()
  await display.mouse.move(movingBox.x+movingBox.width/2,movingBox.y+movingBox.height*.2)
  await display.waitForFunction(() => {
    const svg=document.querySelector('[data-artifact] svg[data-scene=true]')
    const height=Number(svg?.viewBox.baseVal.height), line=svg?.querySelector('line')
    return !!line && Number(line.getAttribute('y1'))/height > .195 && Number(line.getAttribute('y1'))/height < .205
  })
  blind=await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.7)<.001)
  assert.ok(Math.abs(blind.y1/blind.height-.2)<.005)
  assert.equal(await movingSlider.getAttribute('aria-valuenow'),'80')
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  await blindScene.screenshot({path:evidence+'blind-moving-draft-display.png'})
  const movingResponse=nextSend()
  await display.mouse.up()
  await movingResponse
  await display.getByText(/^Opening$/).waitFor()
  await display.waitForFunction(() => {
    const slider=document.querySelector('[role=slider][aria-label="Open percentage"]')
    // A dropped slider holds where it was let go until the device reports (control.tsx); the scene still draws the blind where it is.
    return slider?.getAttribute('aria-valuenow')==='80' && slider.dataset.pending==='true'
  })
  await display.locator('.hw-value').getByText('30%',{exact:true}).waitFor()
  blind=await blindGeometry()
  assert.ok(Math.abs(blind.clipHeight/blind.height-.7)<.001)
  assert.ok(Math.abs(blind.y1/blind.height-.2)<.005)
  const stopButton=display.getByRole('button',{name:'Stop',exact:true})
  await stopButton.waitFor()
  await Promise.all([nextSend(),stopButton.press('Enter')])
  assert.equal(intents.at(-1).action,'stop')
  await display.getByText(/^Open$/).waitFor()
  await stopButton.waitFor({state:'hidden'})
  // Stopping ends the travel, so the dashed target the tile sent goes with it (v2 parity).
  await display.waitForFunction(() => !document.querySelector('[data-artifact] svg[data-scene=true] line'))
  assert.equal(await display.locator('[role=slider][aria-label="Open percentage"]').getAttribute('data-pending'),'false')
  await check('blind-no-stop','cover','Blind stop grant absent','2 × 2',/30%/,{...read('blind'),key:'examples.blind-no-stop'})
  assert.equal(await display.getByRole('button',{name:'Stop',exact:true}).isDisabled(),true)
  for (const [key,resource,expected] of [
    ['blind-zero','Blind closed',/0%/],['blind-full','Blind fully open',/100%/],
    ['blind-missing','Blind position unavailable',/Position unavailable|—/],
  ]) {
    await check(key,'cover',resource,'2 × 2',expected,{...read('blind'),key:'examples.'+key})
    const geometry=await blindGeometry()
    if (key==='blind-zero') assert.ok(Math.abs(geometry.clipHeight-geometry.height)<.001)
    if (key==='blind-full') assert.equal(geometry.clipHeight,0)
    if (key==='blind-missing') {
      assert.equal(geometry.clipHeight,null)
      assert.equal(geometry.y1,null)
    }
  }
  assert.deepEqual(errors,[])
  writeFileSync(evidence+'results.json', JSON.stringify({browser:browser.version(),dpr:1,records,intents,adjustmentIntents},null,2))
} catch (error) {
  for (const page of [studio,display]) if (page) {
    console.error((await page.locator('body').innerText().catch(()=> '')).slice(0,700))
    await page.screenshot({path:evidence+(page===studio?'studio':'display')+'-failure.png'}).catch(()=>{})
  }
  throw error
} finally {
  await browser?.close()
  await stop?.()
  await app.close()
  await database.close()
}
