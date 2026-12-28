// HAK-793: every built-in page with a complication in each place, as their samples and at their longest, on a 12-hour
// clock at four screens. The page's own words stay whole, readings stay whole when they are samples, and nothing
// overlaps. Pictures go to examples/widgets/dist/evidence/page-complications.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { build } from 'vite'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'
import { buildBuiltins } from '../../../dev/widgets/build-builtins.mjs'
import { previewComplication, previewData, standardRegistry as registry, worstCaseComplication } from '@haku/contracts/widgets'

const packages = JSON.parse(await buildBuiltins())
const byKey = new Map(packages.map(item => [item.key, item]))
const files = [await build({
  configFile:false, envFile:false, logLevel:'error', plugins:[iconCatalog()],
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'packages/renderer-react/visual/widget-page-complications-entry.mjs',name:'PageComplications',formats:['iife']}},
})].flat().flatMap(item => item.output)
const out = 'examples/widgets/dist/evidence/page-complications'
await mkdir(out,{recursive:true})
const format = {locale:'en-GB',hourCycle:'h12'}
const screens = [[590,384],[860,480],[1180,820],[820,1180]]
const sets = {
  readings: ['haku.high-low','haku.sensor-reading','haku.now-playing-reading','haku.status-reading'],
  long: ['haku.next-event','haku.daylight-left','haku.climate-reading','haku.next-to-do'],
}
const shown = {
  readings: key => previewComplication(byKey.get(key),registry,format),
  long: key => previewComplication(byKey.get(key),registry,format),
  worst: key => worstCaseComplication(byKey.get(key),registry),
}
// HAKU_CHROME may name a Chrome binary when the chrome channel isn't installed.
const browser = await chromium.launch(process.env.HAKU_CHROME ? {executablePath:process.env.HAKU_CHROME} : {channel:'chrome'})
const wrong = []
try {
  const page = await browser.newPage({viewport:{width:1300,height:1300},deviceScaleFactor:Number(process.env.HAKU_SCALE ?? 1)})
  await page.setContent('<style>body{background:#101214 !important}</style>')
  await page.addStyleTag({content:files.find(file => file.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(file => file.type === 'chunk').code})
  for (const manifest of packages.filter(item => item.kind === 'widget' && item.slots)) {
    const sample = previewData(manifest,'page',registry)
    const resources = Object.fromEntries(Object.entries(sample.reports).map(([key,report]) => [key,
      {id:key,label:key,capability:manifest.inputs[key].capability,report,availability:'ready',actions:[],complete:true}]))
    for (const [set,resolve] of Object.entries(shown)) for (const [width,height] of screens) {
      const complications = Object.fromEntries(Object.keys(manifest.slots).map((slot,i) => [slot,resolve((sets[set] ?? sets.long)[i])]))
      const {status,path,places,cut,over} = await page.evaluate(async props => {
        window.mount(props)
        await document.fonts.ready
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        const shown = [...document.querySelectorAll('.hw-text')].filter(el => el.offsetWidth)
        const short = shown.filter(el => el.scrollWidth > el.clientWidth + 1)
        const boxes = [...document.querySelectorAll('.hw-slot')].filter(el => el.offsetWidth).map(el => el.getBoundingClientRect())
        const others = shown.filter(el => !el.closest('.hw-slot')).map(el => [el.textContent,el.getBoundingClientRect()])
        const {status,path} = window.report()
        return { status, path, places: boxes.length, cut: short.filter(el => el.closest('.hw-slot,.hw-decoration')).map(el => [el.textContent,!!el.closest('.hw-slot')]),
          over: others.filter(([,a]) => boxes.some(b => Math.min(a.right,b.right)-Math.max(a.left,b.left) > 1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) > a.height/2)).map(([text]) => text) }
      },{manifest,registry,footprint:'page',resources,settings:sample.settings,complications,
        env:{timeZone:sample.timeZone,now:sample.now,width,height,theme:'dark',...format}})
      const name = [manifest.key,set,width+'x'+height].join(' ')
      await page.locator('.hw').first().screenshot({path:`${out}/${name.replaceAll(' ','-')}.png`})
      if (status !== 'ok') wrong.push(name+': '+status+' at '+path)
      if (places !== Object.keys(manifest.slots).length) wrong.push(name+': '+places+' places drawn')
      // Weather 2's narrow column cuts a name before its reading.
      const allowed = set === 'worst' || manifest.key === 'haku.weather-2'
      for (const [text,place] of cut) if (!place || !allowed) wrong.push(name+': cuts "'+text+'"')
      for (const text of over) wrong.push(name+': a place lies over "'+text+'"')
    }
  }
} finally { await browser.close() }
assert.deepEqual(wrong,[])
console.log('Every page makes room for its complications.')
