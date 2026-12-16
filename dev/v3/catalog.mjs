// Draws every v3 built-in at every size from its own preview (doc 30, HAK-279) and saves the boards beside the other
// evidence. Fails if a tile fails to render, shows a Setup or fallback tile, or draws generated data. Fit findings are
// recorded in catalog.json for review; publishing measures fit on its own.
import { build } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const out = 'examples/widget-v3/dist/evidence/'
const manifests = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/v3-builtins.json','utf8'))
mkdirSync(out,{recursive:true})
const result = await build({configFile:false,envFile:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'dev/v3/catalog.jsx',name:'Catalog',formats:['iife']}}})
const files = [result].flat().flatMap(x=>x.output)
const browser = await chromium.launch({channel:'chrome'})
const report = []
try {
  const page = await browser.newPage({viewport:{width:1400,height:1000},deviceScaleFactor:1,locale:'en-GB'})
  page.on('pageerror',e=>{console.error(e.message);process.exitCode=1})
  await page.route('**/*',route=>route.abort())
  await page.setContent('<!doctype html><div id="root"></div>')
  await page.addStyleTag({content:files.find(x=>x.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(x=>x.type==='chunk').code})
  for (const theme of ['dark','light']) {
    await page.evaluate(data=>window.catalog(data),{manifests,theme})
    await page.getByText('v3 catalog · '+theme).waitFor({timeout:5000})
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))})
    await page.locator('main').screenshot({path:out+'catalog-'+theme+'.png',scale:'css',animations:'disabled'})
    const tiles = await page.evaluate(()=>window.inspectTiles())
    const problems = await page.evaluate(()=>[
      ...Array.from(document.querySelectorAll('[data-render-failed],[data-fallback]'),el=>'fallback in '+el.closest('[data-catalog]')?.dataset.catalog),
      ...Array.from(document.querySelectorAll('[data-generated]'),el=>'generated data in '+el.closest('[data-catalog]')?.dataset.catalog),
      ...Array.from(document.querySelectorAll('article.hv3'),el=>/\bSetup\b/.test(el.textContent) ? 'Setup in '+el.getAttribute('aria-label') : '').filter(Boolean),
    ])
    const failed = tiles.filter(t=>t.status!=='ok').map(t=>t.title+' '+t.footprint+' '+t.status)
    report.push({theme,tiles:tiles.length,failed,problems})
    console.log(theme,tiles.length,'tiles',failed.length ? failed.length+' fit findings' : 'all fit',problems.length ? problems : '')
    if (problems.length) process.exitCode = 1
  }
  writeFileSync(out+'catalog.json',JSON.stringify(report,null,2))
} finally { await browser.close() }
