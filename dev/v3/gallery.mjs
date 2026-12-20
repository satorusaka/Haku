// Local, offline navigation for the screenshots produced by e2e, the catalog and the skeleton proofs. The v2/v3 review
// boards went with v2, so the gallery no longer reads review.json.
import { readFileSync, writeFileSync, accessSync } from 'node:fs'
const dir = new URL('../../examples/widget-v3/dist/evidence/', import.meta.url)
const load = file => JSON.parse(readFileSync(new URL(file,dir),'utf8'))
const {records,browser,dpr} = load('results.json')
function picture(id) {
  if (!/^(calendar\/)?[a-zA-Z0-9-]+$/.test(id)) throw Error('Invalid capture name')
  accessSync(new URL(id+'.png',dir))
  return `<a href="${id}.png"><img loading="lazy" src="${id}.png" alt="${id}"></a>`
}
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const views = ['month-2x2','month-4x4','month-6x4','two-months-4x2','up-next-month-4x2','three-days-4x2','week-4x2','week-6x2',
  'month-6x4-busy','month-6x4-dense','month-4x4-partial','month-4x4-ja','week-4x2-monday']
const states = ['2x2-100','4x2-100','4x4-100','4x6-100','2x2-75','4x2-75','4x4-75','4x6-75','empty','long-title','12-hour']
writeFileSync(new URL('index.html',dir),`<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Haku · UI Foundations review</title>
<style>
body{background:#101113;color:#f6f6f8;font:16px/1.5 system-ui;margin:3vw auto;padding:0 3vw;max-width:1260px}
a{color:#74e0cf;margin-right:1em}nav{display:flex;flex-wrap:wrap;gap:8px}
h1,h2{letter-spacing:-.03em}h2{margin-top:2em}summary{cursor:pointer;padding:12px 0}
details,section{border-top:1px solid #343539}img{vertical-align:top;max-width:100%}
article{display:flex;flex-wrap:wrap;gap:12px;padding-bottom:16px}small{color:#bfc0c6}
table{border-collapse:collapse;font-variant-numeric:tabular-nums;margin:12px 0 18px}
th,td{border-bottom:1px solid #343539;padding:6px 12px;text-align:left}th[scope=row]{font-weight:400}
</style>
<h1>Haku · UI Foundations</h1>
<nav><a href="#catalog">Catalog</a><a href="#calendar">Up Next</a><a href="#calendar-views">Calendar views</a><a href="#pairs">Studio and Display</a><a href="editor.png">Editor</a><a href="results.json">Studio and Display measurements</a></nav>
<p>Chrome ${escape(browser)} · DPR ${Number(dpr)} · Singapore · Simulated data</p>
<h2 id="catalog">Catalog</h2>
<p>Every built-in at every size, drawn from its own preview data (doc 30) as Studio's catalog shows it. <a href="catalog.json">Fit findings</a></p>
<article>${['dark','light'].map(theme=>`<div><p>${theme}</p>${picture('catalog-'+theme)}</div>`).join('')}</article>
<h2 id="calendar">Up Next · Round 3</h2>
<article>${states.map(id=>`<div><p>${id}</p>${picture('calendar/'+id)}</div>`).join('')}</article>
<h2 id="calendar-views">Calendar views · Round 3</h2>
<p>Month, Two Months, Up Next + Month, 3 Days and Week from the lab's made-up fixtures, at 2× for review. Compare with the Calendar Round 3 board.</p>
<article>${views.map(id=>`<div><p>${id}</p>${picture('calendar/'+id)}</div>`).join('')}</article>
<h2 id="pairs">${records.length} paired captures</h2>
<p>Studio appears first, followed by Display. Mean difference uses the largest absolute RGB channel difference per pixel on a 0–255 scale.</p>
${records.map(({name,resource,size,pixels})=>`<section><p>${escape(name)} · ${escape(resource)} · ${escape(size)} <small>Mean difference ${pixels.meanDelta.toFixed(2)}</small></p><article>${picture(name+'-studio')}${picture(name+'-display')}</article></section>`).join('')}`)
