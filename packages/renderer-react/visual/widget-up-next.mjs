// Verify the actual packaged authoring examples at the known development targets.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'vite'
import calendar from '../../../examples/widgets/calendar.ts'
import tasks from '../../../examples/widgets/tasks.ts'
import { fixtures, clock, zone, registry } from '../../../apps/server/dev/widgets/fixtures.mjs'
import { canonicalJson, parseManifest } from '@haku/contracts/widgets'

const result = await build({
  configFile:false, envFile:false, logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'packages/renderer-react/visual/widget-layout-entry.mjs',name:'CalendarProof',formats:['iife']}},
})
const files = [result].flat().flatMap(item=>item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {channel:'chrome'})
try {
  const page = await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',route=>route.abort())
  await page.addStyleTag({content:files.find(file=>file.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(file=>file.type==='chunk').code})
  await mkdir('examples/widgets/dist/evidence/calendar',{recursive:true})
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
    return page.locator('.hw-list')
  }
  for(const zoom of [75,100]) for(const footprint of ['2x2','4x2','4x4','4x6']){
    const list = await mount(footprint,'round3',{zoom})
    const time = await list.locator('.hw-entry:visible').first().innerText()
    assert.match(time,/New Event/)
    assert.match(time,/09:00|9:00/)
    assert.match(await list.locator('.hw-list-leading').innerText(),/12 DEC/i)
    const visible = await list.locator('.hw-entry:visible').count()
    // Ten events from now until the month ahead ends (12 Jan): the rest are outside the list's range.
    if (visible < 10) {
      assert.match(await list.locator('.hw-footer').innerText(),new RegExp((10-visible)+' more event'))
      assert.ok(await list.locator('.hw-more-tones i').count()>0)
    }
    if (footprint==='2x2') assert.match(time,/Tomorrow/)
    if (footprint==='4x2' && zoom===100) assert.equal(visible,2)
    if (footprint==='4x6') assert.match(await list.innerText(),/All day/i)
    await page.locator('.hw').screenshot({path:'examples/widgets/dist/evidence/calendar/'+footprint+'-'+zoom+'.png'})
  }
  const long = await mount('4x2','long-title')
  const title = long.locator('.hw-entry:visible [data-role=title]').first()
  assert.ok(await title.evaluate(node=>node.scrollWidth>node.clientWidth))
  assert.match(await long.locator('.hw-entry:visible').first().innerText(),/09:30|9:30/)
  await page.locator('.hw').screenshot({path:'examples/widgets/dist/evidence/calendar/long-title.png'})
  const h12 = await mount('4x4','round3',{hourCycle:'h12'})
  assert.match(await h12.innerText(),/9:00 AM/i)
  await page.locator('.hw').screenshot({path:'examples/widgets/dist/evidence/calendar/12-hour.png'})
  const empty = await mount('4x4','empty')
  assert.match(await empty.innerText(),/No upcoming events/)
  assert.equal(await empty.locator('.hw-entry').count(),0)
  await page.locator('.hw').screenshot({path:'examples/widgets/dist/evidence/calendar/empty.png'})
  const partial = await mount('4x2','partial',{tinted:true})
  assert.match(await partial.locator('.hw-footer').innerText(),/More items|Coverage incomplete/)
  assert.equal(await partial.locator('.hw-more-tones').count(),0)
  const deadline = await mount('4x2','tasks',{},tasks)
  assert.match(await deadline.innerText(),/Submit invoices/)
  console.log('Calendar browser proofs passed')
} finally { await browser.close() }
