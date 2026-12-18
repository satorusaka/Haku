// Calendar Round 3 proofs (doc 25): render every calendar reference widget from the lab fixtures, assert the planner's
// dates, lanes and counts in the browser, and save captures for visual review beside the board.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'vite'
import upNext from '../../../examples/widget-v3/calendar.ts'
import month from '../../../examples/widget-v3/month.ts'
import twoMonths from '../../../examples/widget-v3/two-months.ts'
import upNextMonth from '../../../examples/widget-v3/up-next-month.ts'
import threeDays from '../../../examples/widget-v3/three-days.ts'
import week from '../../../examples/widget-v3/week.ts'
import { fixtures, clock, zone, registry } from '../../../apps/server/dev/v3/fixtures.mjs'
import { canonicalJson, parseManifest } from '@haku/contracts/v3'

const out = 'examples/widget-v3/dist/evidence/calendar/'
const result = await build({
  configFile:false, envFile:false, logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'packages/renderer-react/visual/v3-layout-entry.mjs',name:'CalendarViews',formats:['iife']}},
})
const files = [result].flat().flatMap(item=>item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {channel:'chrome'})
try {
  const page = await browser.newPage({serviceWorkers:'block',deviceScaleFactor:2})
  await page.route('**/*',route=>route.abort())
  await page.addStyleTag({content:files.find(file=>file.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(file=>file.type==='chunk').code})
  await mkdir(out,{recursive:true})
  async function mount(packageSource,footprint,resource,options={},settings) {
    const {manifest,diagnostics} = parseManifest(canonicalJson(packageSource),registry)
    assert.deepEqual(diagnostics.filter(d=>d.severity==='error'),[])
    const [cols,rows] = footprint.split('x').map(Number)
    const zoom = options.zoom ?? 100
    const alias = Object.keys(manifest.inputs)[0]
    const report = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return window.report()
    },{
      manifest,registry,footprint,settings,resources:{[alias]:fixtures.find(item=>item.id===resource)},
      env:{width:cols*80*(zoom/100)-8,height:rows*80*(zoom/100)-8,timeZone:zone,now:Date.parse(clock),firstWeekday:0,...options},
    })
    assert.equal(report.status,'ok',JSON.stringify({key:manifest.key,footprint,resource,options,report}))
    return page.locator('.hv3')
  }
  const shot = name => page.locator('.hv3').screenshot({path:out+name+'.png'})

  // Month 2×2: five Sunday-first rows, today squared, holidays red, marks under days with events.
  let tile = await mount(month,'2x2','round3')
  assert.equal(await tile.locator('.hv3-cal-week').count(),5)
  assert.equal(await tile.locator('[data-today] b').innerText(),'12')
  assert.equal(await tile.locator('[data-holiday] b').innerText(),'25')
  assert.ok(await tile.locator('.hv3-cal-date[data-marked]').count() >= 10)
  await shot('month-2x2')
  // Month 4×4 and 6×4: only the weeks December needs (five rows, Nov 29 – Jan 2), the multi-day course in one lane,
  // "+N" where a day overflows.
  for (const footprint of ['4x4','6x4']) {
    tile = await mount(month,footprint,'round3')
    assert.equal(await tile.locator('.hv3-cal-week').count(),5)
    assert.equal(await tile.locator('.hv3-cal-date').first().innerText(),'29')
    assert.ok(await tile.locator('.hv3-cal-chip').count() > 8)
    assert.match(await tile.locator('.hv3-cal-more').first().innerText(),/^\+\d$/)
    await shot('month-'+footprint)
  }
  // Previous and next month from the setting.
  tile = await mount(month,'4x4','round3',{},{month:1})
  assert.match(await tile.locator('.hv3-cal-title').innerText(),/january/i)
  // Doc 14 lanes on a busy month.
  tile = await mount(month,'6x4','busy')
  await shot('month-6x4-busy')
  // Incomplete coverage: later days are marked unknown, never empty.
  tile = await mount(month,'4x4','partial')
  assert.equal(await tile.locator('.hv3-cal-date[data-unknown]').count(),14) // Dec 20 – Jan 2
  await shot('month-4x4-partial')

  tile = await mount(twoMonths,'4x2','round3')
  assert.deepEqual((await tile.locator('.hv3-cal-title').allInnerTexts()).map(t=>t.toLowerCase()),['december','january'])
  await shot('two-months-4x2')
  tile = await mount(upNextMonth,'4x2','round3')
  assert.match(await tile.innerText(),/New Event/)
  await shot('up-next-month-4x2')
  tile = await mount(threeDays,'4x2','round3')
  assert.match(await tile.locator('.hv3-cal-day-head').first().innerText(),/SAT 12/i)
  // A day with nothing left stays empty, without a "No more events" note (three-days.ts).
  assert.doesNotMatch(await tile.innerText(),/No more events/)
  await shot('three-days-4x2')
  for (const footprint of ['4x2','6x2']) {
    tile = await mount(week,footprint,'round3')
    assert.equal(await tile.locator('.hv3-cal-day-head').count(),7)
    assert.ok(await tile.locator('.hv3-cal-chip').count() >= 6)
    await shot('week-'+footprint)
  }
  for (const footprint of ['2x2','4x2','4x4','4x6']) {
    await mount(upNext,footprint,'round3')
    await shot('up-next-'+footprint)
  }
  await mount(upNext,'4x4','empty'); await shot('up-next-4x4-empty')
  await mount(upNext,'4x2','long-title'); await shot('up-next-4x2-long-title')
  await mount(upNext,'4x4','round3',{hourCycle:'h12'}); await shot('up-next-4x4-12-hour')
  // Every view fits at 75% too, in en-US (Sunday, 12-hour), en-GB (Monday, 24-hour) and ja-JP.
  const views = [[month,'2x2'],[month,'4x4'],[month,'6x4'],[twoMonths,'4x2'],[upNextMonth,'4x2'],[threeDays,'4x2'],[week,'4x2'],[week,'6x2'],
    [upNext,'2x2'],[upNext,'4x2'],[upNext,'4x4'],[upNext,'4x6']]
  const profiles = [{locale:'en-US',firstWeekday:0,hourCycle:'h12'},{locale:'en-GB',firstWeekday:1,hourCycle:'h23'},{locale:'ja-JP',firstWeekday:0,hourCycle:'h23'}]
  for (const zoom of [75,100]) for (const profile of profiles) for (const [source,footprint] of views) {
    await mount(source,footprint,'round3',{zoom,...profile})
  }
  // Monday first moves the grid to start on Nov 30 and Sunday to the last column.
  tile = await mount(month,'4x4','round3',{locale:'en-GB',firstWeekday:1})
  assert.equal(await tile.locator('.hv3-cal-date').first().innerText(),'30')
  tile = await mount(week,'4x2','round3',{locale:'en-GB',firstWeekday:1})
  assert.match(await tile.locator('.hv3-cal-day-head').first().innerText(),/7/)
  await shot('week-4x2-monday')
  tile = await mount(month,'4x4','round3',{locale:'ja-JP'})
  await shot('month-4x4-ja')
  // New York on the day clocks fall back (1 Nov 2026): civil days, not 24-hour steps.
  tile = await mount(month,'4x4','round3',{timeZone:'America/New_York',now:Date.parse('2026-11-01T16:00:00Z')})
  assert.equal(await tile.locator('[data-today] b').innerText(),'1')
  assert.equal(await tile.locator('.hv3-cal-date').first().innerText(),'1')
  // Worst case at the negotiated cap: 80 events in one month still fit, with "+N" carrying the rest.
  tile = await mount(month,'6x4','dense')
  const chips = await tile.locator('.hv3-cal-chip').count()
  const more = (await tile.locator('.hv3-cal-more').allInnerTexts()).reduce((sum,text)=>sum+Number(text.slice(1)),0)
  assert.ok(chips > 0 && more > 0)
  console.log(JSON.stringify({dense:{chips,hiddenCounted:more}}))
  await shot('month-6x4-dense')
  console.log('Calendar view proofs passed')
} finally { await browser.close() }
