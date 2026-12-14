import { build } from 'vite'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { fixtures,clock,zone,registry } from '../../apps/server/dev/v3/fixtures.mjs'

// Match visual elements across the two renderers by purpose rather than DOM order.
const landmarks = {
  climate: [
    ['Title', '[data-role=title].hd2-text', '[data-role=title].hv3-text', 'text'],
    ['Status', '[data-role=label].hd2-text', '[data-role=label].hv3-text', 'text'],
    ['Power icon', '.hd2-chip svg', '[aria-label=Power] svg'],
    ['More icon', '[data-more] svg', '.hv3-disclosure svg', 'box', ['4x2','4x4','2x2']],
    ['Current temperature', '.hd2-value[role=status], [title="33.5°"]', '.hv3-value:not(.hv3-stepper *)', 'text', ['4x2','4x4','2x2']],
    ['Target control', '[role=spinbutton][aria-valuenow]', '[role=group][aria-label=Target]', 'box', ['4x2','4x4']],
    ['Target value', '[role=spinbutton][aria-valuenow] .hd2-value', '[aria-label=Target] .hv3-value', 'text', ['4x2','4x4']],
    ['Increase icon', '[aria-label=Increase] svg', '[aria-label="Increase Target"] svg', 'box', ['4x2','4x4']],
    ['Decrease icon', '[aria-label=Decrease] svg', '[aria-label="Decrease Target"] svg', 'box', ['4x2','4x4']],
    ['Fan mode control', '[role=spinbutton][aria-valuetext]', '[role=group][aria-label="Fan mode"]', 'box', ['4x4']],
    ['Cool mode icon', 'button[aria-label=Cool] svg', 'button[aria-label=Cool] svg', 'box', ['4x4']],
  ],
  media: [
    ['Artwork', '.hd2-image', '.hv3-image'],
    ['Title', '[data-role=title].hd2-text', '[data-role=title].hv3-text', 'text'],
    ['Artist', '[data-role=label].hd2-text', '[data-role=label].hv3-text:not(.hv3-decoration *)', 'text'],
    ['Previous icon', '[aria-label$=" previous"] svg', '[aria-label=Previous] svg'],
    ['Pause icon', '[aria-label$=" pause"] svg', '[aria-label=Pause] svg'],
    ['Next icon', '[aria-label$=" next"] svg', '[aria-label=Next] svg'],
    ['Progress track', '.hd2-range-track', '.hv3-progress, .hv3-track, [data-track=bar][role=slider]'],
    ['Progress fill', '.hd2-range-fill', '.hv3-progress > span, .hv3-fill'],
    ['More icon', '[data-more] svg', '.hv3-disclosure svg'],
  ],
  blind: [
    ['Title', '[data-role=title].hd2-text', '[data-role=title].hv3-text', 'text'],
    ['Actual position', '.hd2-value', '.hv3-value', 'text'],
    ['Cover state', '[data-role=label].hd2-text', '[data-role=label].hv3-text', 'text'],
    ['Range', '.hd2-surface', '[role=slider]'],
    ['Scene viewport', '.hd2-level', 'svg[data-scene="true"]'],
  ],
}

function measurePairs(landmarks) {
  const board = document.querySelector('main').getBoundingClientRect()
  const rect = (box, origin) => ({
    x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height,
  })
  const measure = (tile, selector, mode, origin) => {
    const element = Array.from(tile.querySelectorAll(selector)).find(el=>el.checkVisibility({
      opacityProperty:true,visibilityProperty:true,
    }))
    if (!element) return null
    let bounds = element.getBoundingClientRect()
    let textMetrics = {}
    if (mode === 'text') {
      const text = element.textContent.trim()
      if (!text) return null
      const range = document.createRange()
      range.selectNodeContents(element)
      bounds = range.getBoundingClientRect()
      textMetrics = {text,fontSize:parseFloat(getComputedStyle(element).fontSize)}
    }
    if (!bounds.width || !bounds.height || bounds.right<=origin.left || bounds.left>=origin.right
      || bounds.bottom<=origin.top || bounds.top>=origin.bottom) return null
    return {...rect(bounds,origin),...textMetrics}
  }
  return Array.from(document.querySelectorAll('[data-review-widget]')).flatMap(pair => {
    const {reviewWidget: widget, reviewFootprint: footprint} = pair.dataset
    if (!landmarks[widget]) return []
    const v2 = pair.querySelector('[data-review-version="2"]')
    const v3 = pair.querySelector('[data-review-version="3"]')
    const reference = v2.getBoundingClientRect()
    const candidate = v3.getBoundingClientRect()
    return [{widget,footprint,crops:{v2:rect(reference,board),v3:rect(candidate,board)},
      landmarks:landmarks[widget].filter(([, , , , footprints])=>!footprints || footprints.includes(footprint))
        .map(([name,refSelector,selector,mode])=>({
          name,v2:measure(v2,refSelector,mode,reference),v3:measure(v3,selector,mode,candidate),
        }))}]
  })
}

function compare(screenshot, pairs, theme, zoom) {
  if (!pairs.some(pair=>pair.widget==='climate') || !pairs.some(pair=>pair.widget==='media')) {
    throw Error('Missing Climate or Media comparison pairs')
  }
  const source = PNG.sync.read(screenshot)
  // A compact contact sheet preserves each original crop at 1×. Left is v2.
  const gutter = 12
  const width = Math.max(...pairs.map(pair=>Math.round(pair.crops.v2.width)))
  const image = new PNG({width:2*width+gutter,height:pairs.reduce((sum,pair)=>sum+Math.round(pair.crops.v2.height)+gutter,0)-gutter})
  for (let i=0;i<image.data.length;i+=4) {
    image.data[i] = image.data[i+1] = image.data[i+2] = theme==='light'?232:17
    image.data[i+3] = 255
  }
  let y = 0
  const measurements = pairs.map(pair=>{
    const {v2,v3} = pair.crops
    const w = Math.round(v2.width)
    const h = Math.round(v2.height)
    if (v2.width!==v3.width || v2.height!==v3.height) throw Error('Comparison crop sizes differ')
    PNG.bitblt(source,image,Math.round(v2.x),Math.round(v2.y),w,h,0,y)
    PNG.bitblt(source,image,Math.round(v3.x),Math.round(v3.y),w,h,width+gutter,y)
    const sheetY = y
    let total = 0
    let changed = 0
    for (let row=0;row<h;row++) for (let col=0;col<w;col++) {
      const a = ((y+row)*image.width+col)*4
      const b = a+(width+gutter)*4
      const delta = Math.abs(image.data[a]-image.data[b])
        + Math.abs(image.data[a+1]-image.data[b+1])
        + Math.abs(image.data[a+2]-image.data[b+2])
      total += delta
      if (delta) changed++
    }
    y += h+gutter
    const geometry = pair.landmarks.map(landmark=>{
      const {v2,v3} = landmark
      const delta = v2 && v3 ? Object.fromEntries(['x','y','width','height','fontSize']
        .filter(key=>key in v2 && key in v3).map(key=>[key,v3[key]-v2[key]])) : null
      return {...landmark,delta}
    })
    if (pair.widget === 'blind') {
      const bounds = Object.fromEntries(geometry.map(({name,v3})=>[name,v3]))
      const range = bounds.Range
      const scene = bounds['Scene viewport']
      const readout = bounds['Actual position']
      if (!scene || !range || ['x','y','width','height'].some(key=>Math.abs(scene[key]-range[key])>1)) {
        throw Error('Blind scene does not fill the range at '+pair.footprint+' '+theme+' '+zoom+'%')
      }
      if (!readout || readout.y < scene.y || readout.y+readout.height > scene.y+scene.height) {
        throw Error('Blind position readout is outside the scene at '+pair.footprint+' '+theme+' '+zoom+'%')
      }
    }
    return {...pair,landmarks:geometry,sheetY,width:w,height:h,
      pixels:{meanRgbError:total/(w*h*3),changedFraction:changed/(w*h)}}
  })
  const imageId = 'parity-'+theme+'-'+zoom
  writeFileSync(out+'evidence/'+imageId+'.png',PNG.sync.write(image))
  return {imageId,pairs:measurements}
}

const out = 'examples/widget-v3/dist/'
const manifests = Object.fromEntries(['readout','light','climate','media','calendar','blind'].map(name=>[name,JSON.parse(readFileSync(out+name+'.json','utf8'))]))
mkdirSync(out+'evidence',{recursive:true})
const result = await build({configFile:false,envFile:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{write:false,lib:{entry:'dev/v3/review.jsx',name:'Review',formats:['iife']}}})
const files = [result].flat().flatMap(x=>x.output)
const browser = await chromium.launch({channel:'chrome'})
try {
  const page = await browser.newPage({viewport:{width:1260,height:1100},timezoneId:zone,deviceScaleFactor:1,locale:'en-GB'})
  page.on('pageerror',e=>console.error(e.message))
  await page.route('**/*',route=>route.abort())
  await page.setContent('<!doctype html><div id="root"></div>')
  await page.addStyleTag({content:files.find(x=>x.fileName.endsWith('.css')).source})
  await page.addScriptTag({content:files.find(x=>x.type==='chunk').code})
  const reports = []
  for (const zoom of [100,75]) for (const theme of ['dark','light','tinted']) {
    await page.evaluate(data=>window.board(data),{fixtures,clock,zone,registry,manifests,theme,zoom})
    await page.getByText('UI foundations · '+theme+' · '+zoom+'%').waitFor({timeout:5000})
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))})
    const pairBounds = await page.evaluate(measurePairs,landmarks)
    const screenshot = await page.locator('main').screenshot({path:out+'evidence/review-'+theme+'-'+zoom+'.png',scale:'css',animations:'disabled'})
    const parity = compare(screenshot,pairBounds,theme,zoom)
    if(await page.locator('[data-render-failed]').count()) throw Error('A subtree failed to render')
    const tiles = await page.evaluate(()=>window.inspectTiles())
    if (tiles.length!==Object.values(manifests).reduce((n,m)=>n+m.layouts.length,0)) throw Error('Missing review tiles')
    const failures = await page.evaluate(()=>Array.from(document.querySelectorAll('.hv3')).flatMap(root=>
      Array.from(root.querySelectorAll('.hv3-value,.hv3-row,.hv3-column,[data-impossible=true]'))
        .filter(e=>e.getClientRects().length && (e.scrollHeight>e.clientHeight+1 || e.scrollWidth>e.clientWidth+1 || e.dataset.impossible==='true'))
        .map(e=>[root.getAttribute('aria-label'),root.dataset.footprint,e.dataset.path,e.offsetWidth,e.offsetHeight,e.scrollWidth,e.scrollHeight,e.dataset.impossible])))
    const missingLandmarks = parity.pairs.flatMap(({widget,footprint,landmarks})=>
      landmarks.flatMap(({name,v2,v3})=>[
        ...(v2 ? [] : [{widget,footprint,name,version:2}]),
        ...(v3 ? [] : [{widget,footprint,name,version:3}]),
      ]))
    reports.push({zoom,theme,tiles,scrollDiagnostics:failures,missingLandmarks,parity})
    const failedTiles = tiles.filter(t=>t.status!=='ok')
    if (failedTiles.length || missingLandmarks.length) process.exitCode=1
    console.log(theme,zoom,failedTiles.map(t=>t.title+' '+t.footprint))
    if (missingLandmarks.length) console.error('Missing visible landmarks',missingLandmarks)
  }
  writeFileSync(out+'evidence/review.json',JSON.stringify(reports,null,2))
} finally { await browser.close() }
