// Loading skeletons (doc 30, HAK-282): draws every built-in with inputs while it waits for its first report, checks
// the timing (surface only before 300 ms, skeleton after, data fades in no sooner than 300 ms later) and saves boards
// beside the other evidence. Pass --video to also film the shimmer and the reveal (needs ffmpeg on the PATH): the page's
// animations are paused and stepped frame by frame, so the film is smooth however slow the machine is.
import { build } from 'vite'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const out = 'examples/widgets/dist/evidence/'
const video = process.argv.includes('--video')
const manifests = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json','utf8'))
  .filter(manifest=>manifest.layouts && Object.keys(manifest.inputs).length)
mkdirSync(out,{recursive:true})
const result = await build({configFile:false,envFile:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'dev/widgets/skeletons.jsx',name:'Skeletons',formats:['iife']}}})
const files = [result].flat().flatMap(x=>x.output)
const frames = video ? mkdtempSync(join(tmpdir(),'skeleton-frames-')) : undefined
let frame = 0, page
const browser = await chromium.launch({channel:'chrome'})
try {
  const context = await browser.newContext({viewport:{width:1400,height:1000},deviceScaleFactor:1,locale:'en-GB'})
  page = await context.newPage()
  page.on('pageerror',e=>{console.error(e.message);process.exitCode=1})
  await page.route('**/*',route=>route.abort())
  await page.setContent('<!doctype html><div id="root"></div>')
  await page.addStyleTag({content:files.find(x=>x.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(x=>x.type==='chunk').code})
  const phases = () => page.evaluate(()=>Array.from(document.querySelectorAll('article.hw'),el=>el.dataset.skeleton ?? (el.dataset.reveal ? 'reveal' : 'ready')))
  for (const theme of ['dark','light']) {
    // Read the phase just after mounting: the surface only, no skeleton yet. A busy machine can take longer than the
    // delay to get there, and then the check says nothing.
    const first = await page.evaluate(data=>{const start=performance.now();window.skeletons(data);return new Promise(done=>setTimeout(()=>
      done({late:performance.now()-start>=250,phases:Array.from(document.querySelectorAll('article.hw'),el=>el.dataset.skeleton)}),60))},{manifests,theme,motion:'full'})
    assert.ok(first.phases.length && (first.late || first.phases.every(phase=>phase==='waiting')),'surface only before 300 ms: '+first.phases)
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(450)
    const shown = await phases()
    assert.ok(shown.every(phase=>phase==='skeleton'),'skeleton after 300 ms: '+shown)
    const bars = await page.locator('.hw-bar, .hw-redact-block').count()
    console.log(theme,shown.length,'tiles',bars,'bars and blocks')
    // The browser draws a cut-off text's "…" in the colour of the element that cuts it, not of the bar inside.
    const dots = await page.evaluate(()=>Array.from(document.querySelectorAll('.hw-bar'),bar=>bar.parentElement)
      .filter(el=>getComputedStyle(el).color!=='rgba(0, 0, 0, 0)').length)
    assert.equal(dots,0,'texts whose ellipsis would show on their bar')
    await page.waitForTimeout(200)
    if (frames) await film(2 * 1600)
    await page.locator('main').screenshot({path:out+'skeleton-'+theme+'.png',scale:'css',animations:'disabled'})
    await page.evaluate(()=>window.deliver())
    await page.waitForTimeout(50)
    assert.ok((await phases()).every(phase=>phase==='reveal' || phase==='skeleton'),'data fades in')
    await page.waitForTimeout(400)
    assert.ok((await phases()).every(phase=>phase==='reveal' || phase==='ready'))
    if (frames) await film(900, true)
    await page.locator('main').screenshot({path:out+'skeleton-'+theme+'-data.png',scale:'css',animations:'disabled'})
  }
  await context.close()
  if (frames) execFileSync('ffmpeg',['-y','-loglevel','error','-framerate','30','-i',join(frames,'%04d.jpg'),
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','20',out+'skeleton-shimmer.mp4'])
} finally {
  await browser.close()
  if (frames) rmSync(frames,{recursive:true,force:true})
}

/** Pause every animation on the page and step it at 30 fps for `ms`, one JPEG a frame. `restart` starts the fade over. */
async function film(ms, restart = false) {
  await page.evaluate(restart=>document.getAnimations().forEach(a=>{a.pause();if(restart)a.currentTime=0}),restart)
  const start = await page.evaluate(()=>document.getAnimations().map(a=>Number(a.currentTime)))
  for (let t = 0; t < ms; t += 1000/30) {
    await page.evaluate(({start,t})=>document.getAnimations().forEach((a,i)=>{a.currentTime=(start[i]??0)+t}),{start,t})
    await page.screenshot({path:join(frames,String(++frame).padStart(4,'0')+'.jpg'),type:'jpeg',quality:85})
  }
  await page.evaluate(()=>document.getAnimations().forEach(a=>a.play()))
}
