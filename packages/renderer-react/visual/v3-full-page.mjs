// Full Page layouts with complication slots (doc 29 step 2): the watch face on a page in both orientations and
// three themes, with Date and Sunset filled, an empty bottom slot and an unavailable Sunset.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'vite'
import watchFace from '../../../examples/widget-v3/watch-face.ts'
import sunset from '../../../examples/widget-v3/sunset.ts'
import date from '../../../examples/widget-v3/date.ts'
import weatherBigTemp from '../../../examples/widget-v3/weather-big-temp.ts'
import weatherWords from '../../../examples/widget-v3/weather-words.ts'
import weatherWeekBoard from '../../../examples/widget-v3/weather-week-board.ts'
import nowPlaying from '../../../examples/widget-v3/now-playing.ts'
import { clock, fixtures, registry, sun, zone } from '../../../apps/server/dev/v3/fixtures.mjs'
import { canonicalJson, parseManifest, resolveComplication, worstCaseComplication } from '@haku/contracts/v3'

const result = await build({
  configFile:false, envFile:false, logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'packages/renderer-react/visual/v3-layout-entry.mjs',name:'FullPageProof',formats:['iife']}},
})
const files = [result].flat().flatMap(item=>item.output)
const out = 'examples/widget-v3/dist/evidence/full-page'
await mkdir(out,{recursive:true})
// HAKU_CHROME may name a Chrome binary when the chrome channel isn't installed.
const browser = await chromium.launch(process.env.HAKU_CHROME ? {executablePath:process.env.HAKU_CHROME} : {channel:'chrome'})
try {
  const page = await browser.newPage({serviceWorkers:'block',viewport:{width:1300,height:1300}})
  await page.route('**/*',route=>route.abort())
  await page.addStyleTag({content:files.find(file=>file.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(file=>file.type==='chunk').code})
  const {manifest,diagnostics} = parseManifest(canonicalJson(watchFace),registry)
  assert.deepEqual(diagnostics,[])
  const format = {locale:'en-GB',timeZone:zone,hourCycle:'h23'}
  const now = new Date(clock)
  const read = ref => ref.startsWith('$sun.') ? sun[ref.slice(5)] ?? undefined : undefined
  const filled = { top: resolveComplication(date,read,now,format), bottom: resolveComplication(sunset,read,now,format) }
  const cases = [
    ['landscape-dark', {width:1180,height:820,theme:'dark'}, filled],
    ['landscape-light', {width:1180,height:820,theme:'light'}, filled],
    ['landscape-tinted', {width:1180,height:820,theme:'dark',tinted:true}, filled],
    ['portrait-dark', {width:820,height:1180,theme:'dark'}, filled],
    ['portrait-light', {width:820,height:1180,theme:'light'}, filled],
    ['bottom-empty', {width:1180,height:820,theme:'dark'}, {top:filled.top}],
    ['sunset-unavailable', {width:1180,height:820,theme:'dark'}, {top:filled.top,bottom:resolveComplication(sunset,()=>undefined,now,format)}],
    ['worst-case', {width:1180,height:820,theme:'dark'}, {top:worstCaseComplication(date,registry),bottom:worstCaseComplication(sunset,registry)}],
    ['landscape-75', {width:1180*.75,height:820*.75,zoom:75,theme:'dark'}, filled],
  ]
  for (const [name, env, complications] of cases) {
    const report = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return window.report()
    },{manifest,registry,footprint:'page',resources:{},complications,env:{timeZone:zone,now:Date.parse(clock),...env}})
    assert.equal(report.status,'ok',name+' '+JSON.stringify(report))
    const slots = await page.locator('.hv3-slot').count()
    assert.equal(slots, Object.keys(complications).length, name)
    if (name === 'sunset-unavailable') assert.equal(await page.locator('[data-slot=bottom]').getAttribute('data-faded'),'true')
    if (name.startsWith('landscape-dark')) {
      assert.match(await page.locator('[data-slot=top]').innerText(),/^SAT 12\s+DEC$/)
      assert.match(await page.locator('[data-slot=bottom]').getAttribute('aria-label'),/Sunset at 19:00/)
    }
    await page.locator('.hv3').screenshot({path:`${out}/watch-face-${name}.png`})
  }
  console.log('Full Page watch face rendered in', cases.length, 'cases.')

  // The weather pages (HAK-296, HAK-460): Big temp, Weather words (the hourly curve over twelve columns) and Week board.
  const weatherPages = { 'big-temp': weatherBigTemp, words: weatherWords, 'week-board': weatherWeekBoard }
  const resource = id => { const { report, availability, label } = fixtures.find(item => item.id === id); return { weather: { capability: 'weather.forecast.v1', report, availability, label, complete: true, actions: [] } } }
  const stations = [
    ['landscape-dark', {width:1180,height:820,theme:'dark'}, 'weather'],
    ['landscape-light', {width:1180,height:820,theme:'light'}, 'weather'],
    ['portrait-dark', {width:820,height:1180,theme:'dark'}, 'weather'],
    ['portrait-tinted', {width:820,height:1180,theme:'dark',tinted:true}, 'weather'],
    ['sparse', {width:1180,height:820,theme:'dark'}, 'weather-sparse'],
    ['landscape-75', {width:1180*.75,height:820*.75,zoom:75,theme:'dark'}, 'weather'],
  ]
  for (const [key, widget] of Object.entries(weatherPages)) {
    const station = parseManifest(canonicalJson(widget),registry)
    assert.deepEqual(station.diagnostics,[],key)
    for (const [name, env, id] of stations) {
      const report = await page.evaluate(async props=>{
        window.mount(props)
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        return window.report()
      },{manifest:station.manifest,registry,footprint:'page',resources:resource(id),complications:filled,env:{timeZone:zone,now:Date.parse(clock),...env}})
      assert.equal(report.status,'ok',key+' '+name+' '+JSON.stringify(report))
      await page.locator('.hv3').screenshot({path:`${out}/weather-${key}-${name}.png`})
      if (key === 'words' && id === 'weather') {
        assert.equal(await page.locator('.hv3-columns').getAttribute('data-visible'),'12',name)
        assert.ok(await page.locator('.hv3-chart path').count() > 0, name)
      }
    }
  }
  console.log('Weather pages rendered in', stations.length * 3, 'cases.')

  // Now playing (HAK-263): the same package as a page widget and as the media.playing cover.
  const playingPackage = parseManifest(canonicalJson(nowPlaying),registry)
  assert.deepEqual(playingPackage.diagnostics,[])
  const media = id => { const { report, availability, label, actions, capability } = fixtures.find(item => item.id === id); return { player: { capability, report, availability, label, complete: true, actions } } }
  const event = { kind: 'media.playing', title: 'Media playing', at: clock, source: 'Living room' }
  const playings = [
    ['page-landscape', {width:1180,height:820,theme:'dark'}, 'media', undefined],
    ['cover-landscape', {width:1180,height:820,theme:'dark'}, 'media', { event }],
    ['cover-stopping', {width:1180,height:820,theme:'light'}, 'media', { event, endsAt: Date.now() + 42_000 }],
    ['cover-portrait', {width:820,height:1180,theme:'dark',tinted:true}, 'media', { event }],
    ['page-75', {width:1180*.75,height:820*.75,zoom:75,theme:'dark'}, 'media', undefined],
  ]
  for (const [name, env, id, cover] of playings) {
    const report = await page.evaluate(async props=>{
      window.mount(props)
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return window.report()
    },{manifest:playingPackage.manifest,registry,footprint:'page',resources:media(id),cover,env:{timeZone:zone,now:Date.parse(clock),...env}})
    await page.locator('.hv3').screenshot({path:`${out}/now-playing-${name}.png`})
    assert.equal(report.status,'ok',name+' '+JSON.stringify(report))
    if (name === 'cover-stopping') assert.match(await page.locator('.hv3-countdown').innerText(), /^Back to Home in 0:4\d$/)
    if (!cover) assert.equal(await page.locator('.hv3-countdown').count(), 0)
  }
  console.log('Now playing rendered in', playings.length, 'cases.')
} finally {
  await browser.close()
}
