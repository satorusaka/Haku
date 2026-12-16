// Verify the actual packaged authoring examples at the known development targets.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'vite'
import calendar from '../../../examples/widget-v3/calendar.ts'
import tasks from '../../../examples/widget-v3/tasks.ts'
import { fixtures, clock, zone, registry } from '../../../apps/server/dev/v3/fixtures.mjs'
import { canonicalJson, parseManifest } from '@haku/contracts/v3'

const result = await build({
  configFile:false, envFile:false, logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'packages/renderer-react/visual/v3-layout-entry.mjs',name:'CalendarProof',formats:['iife']}},
})
const files = [result].flat().flatMap(item=>item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {channel:'chrome'})
try {
  const page = await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>route.abort())
  await page.addStyleTag({content:files.find(file=>file.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(file=>file.type==='chunk').code})
  await mkdir('examples/widget-v3/dist/evidence/calendar',{recursive:true})
  async function mount(footprint,resource,options={},packageSource=calendar) {
    const {manifest,diagnostics} = parseManifest(canonicalJson(packageSource),registry)
    assert.deepEqual(diagnostics,[])
    const [cols,rows] = footprint.split('x').map(Number)
    const zoom = options.zoom ?? 100
    const fixture = fixtures.find(item=>item.id===resource)
    const report = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return window.report()
    },{
      manifest,registry,footprint, resources:{schedule:fixture},
      env:{width:cols*80*(zoom/100)-8,height:rows*80*(zoom/100)-8,timeZone:zone,now:Date.parse(clock),...options},
    })
    assert.equal(report.status,'ok',JSON.stringify({footprint,resource,options,report}))
    return page.locator('.hv3-list')
  }
  for(const zoom of [75,100]) for(const footprint of ['2x2','4x2','4x4','4x6']){
    const list = await mount(footprint,'round3',{zoom})
    const time = await list.locator('.hv3-entry:visible').first().innerText()
    assert.match(time,/New Event/)
    assert.match(time,/09:00|9:00/)
    assert.match(await list.locator('.hv3-list-leading').innerText(),/12 DEC/i)
    const visible = await list.locator('.hv3-entry:visible').count()
    // Ten events from now until the month ahead ends (12 Jan): the rest are outside the list's range.
    if (visible < 10) {
      assert.match(await list.locator('.hv3-footer').innerText(),new RegExp((10-visible)+' more event'))
      assert.ok(await list.locator('.hv3-more-tones i').count()>0)
    }
    if (footprint==='2x2') assert.match(time,/Tomorrow/)
    if (footprint==='4x2' && zoom===100) assert.equal(visible,2)
    if (footprint==='4x6') assert.match(await list.innerText(),/All day/i)
    await page.locator('.hv3').screenshot({path:'examples/widget-v3/dist/evidence/calendar/'+footprint+'-'+zoom+'.png'})
  }
  const long = await mount('4x2','long-title')
  const title = long.locator('.hv3-entry:visible [data-role=title]').first()
  assert.ok(await title.evaluate(node=>node.scrollWidth>node.clientWidth))
  assert.match(await long.locator('.hv3-entry:visible').first().innerText(),/09:30|9:30/)
  await page.locator('.hv3').screenshot({path:'examples/widget-v3/dist/evidence/calendar/long-title.png'})
  const h12 = await mount('4x4','round3',{hourCycle:'h12'})
  assert.match(await h12.innerText(),/9:00 AM/i)
  await page.locator('.hv3').screenshot({path:'examples/widget-v3/dist/evidence/calendar/12-hour.png'})
  const empty = await mount('4x4','empty')
  assert.match(await empty.innerText(),/No upcoming events/)
  assert.equal(await empty.locator('.hv3-entry').count(),0)
  await page.locator('.hv3').screenshot({path:'examples/widget-v3/dist/evidence/calendar/empty.png'})
  const partial = await mount('4x2','partial',{tinted:true})
  assert.match(await partial.locator('.hv3-footer').innerText(),/More items|Coverage incomplete/)
  assert.equal(await partial.locator('.hv3-more-tones').count(),0)
  const deadline = await mount('4x2','tasks',{},tasks)
  assert.match(await deadline.innerText(),/Submit invoices/)
  console.log('Calendar browser proofs passed')
} finally { await browser.close() }
