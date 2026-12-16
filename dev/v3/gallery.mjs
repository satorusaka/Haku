// Local, offline navigation for the screenshots produced by e2e and review.
import { readFileSync, writeFileSync, accessSync } from 'node:fs'
const dir = new URL('../../examples/widget-v3/dist/evidence/', import.meta.url)
const load = file => JSON.parse(readFileSync(new URL(file,dir),'utf8'))
const {records,browser,dpr} = load('results.json')
const boards = load('review.json')
function picture(id) {
  if (!/^(calendar\/)?[a-zA-Z0-9-]+$/.test(id)) throw Error('Invalid capture name')
  accessSync(new URL(id+'.png',dir))
  return `<a href="${id}.png"><img loading="lazy" src="${id}.png" alt="${id}"></a>`
}
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const format = value => Number(value).toFixed(2)
const signed = value => (value>0?'+':'')+format(value)
function comparison({imageId,pairs}) {
  return `<p>From top to bottom: ${pairs.map(pair=>escape(pair.widget)+' '+escape(pair.footprint)).join(' · ')}</p>
    ${picture(imageId)}
    <table><thead><tr><th scope="col">Tile</th><th scope="col">Mean RGB error</th><th scope="col">Pixels changed</th></tr></thead>
    <tbody>${pairs.map(({widget,footprint,pixels})=>`<tr><th scope="row">${escape(widget)} ${escape(footprint)}</th>
      <td>${format(pixels.meanRgbError)}</td><td>${format(100*pixels.changedFraction)}%</td></tr>`).join('')}</tbody></table>
    <details><summary>Geometry landmarks in CSS pixels</summary>
    <p>Values are v3 minus v2. Positions are relative to the top left of each tile.</p>
    <table><thead><tr><th scope="col">Tile and landmark</th><th scope="col">Δ x</th><th scope="col">Δ y</th>
      <th scope="col">Δ width</th><th scope="col">Δ height</th><th scope="col">Δ font size</th></tr></thead>
    <tbody>${pairs.flatMap(({widget,footprint,landmarks})=>landmarks.map(({name,v2,v3,delta})=>
      `<tr><th scope="row">${escape(widget)} ${escape(footprint)} · ${escape(name)}</th>
      ${delta ? ['x','y','width','height','fontSize'].map(key=>'<td>'+(key in delta?signed(delta[key]):'—')+'</td>').join('')
        : `<td colspan="5">Missing in ${v2?'v3':v3?'v2':'both renders'}</td>`}</tr>`)).join('')}</tbody></table></details>`
}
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
<nav><a href="#catalog">Catalog</a><a href="#comparison-crops">Climate, Media and Blind</a><a href="#boards">Comparison boards</a><a href="#calendar">Up Next</a><a href="#calendar-views">Calendar views</a><a href="#pairs">Studio and Display</a><a href="editor.png">Editor</a><a href="results.json">Studio and Display measurements</a></nav>
<p>Chrome ${escape(browser)} · DPR ${Number(dpr)} · Singapore · Simulated data</p>
<h2 id="catalog">Catalog</h2>
<p>Every built-in at every size, drawn from its own preview data (doc 30) as Studio's catalog shows it. <a href="catalog.json">Fit findings</a></p>
<article>${['dark','light'].map(theme=>`<div><p>${theme}</p>${picture('catalog-'+theme)}</div>`).join('')}</article>
<h2 id="comparison-crops">Climate, Media and Blind</h2>
<p>v2 is on the left and v3 is on the right. Mean RGB error averages the absolute differences across all three colour channels and all crop pixels, on a 0–255 scale. <a href="review.json">Review measurements</a></p>
${boards.map(({theme,zoom,parity})=>`<details ${theme==='dark'&&zoom===100?'open':''}><summary>${escape(theme)} · ${Number(zoom)}%</summary>${comparison(parity)}</details>`).join('')}
<h2 id="boards">Reference and candidate</h2>
<p>Compare geometry and hierarchy in each pair. Calendar follows Round 3 and tinted appearance follows v3. Select an image to see it at full size.</p>
${boards.map(({theme,zoom,tiles})=>`<details ${theme==='dark'&&zoom===100?'open':''}><summary>${escape(theme)} · ${Number(zoom)}% · ${tiles.filter(t=>t.status==='ok').length}/${tiles.length} fit</summary>${picture('review-'+theme+'-'+zoom)}</details>`).join('')}
<h2 id="calendar">Up Next · Round 3</h2>
<article>${states.map(id=>`<div><p>${id}</p>${picture('calendar/'+id)}</div>`).join('')}</article>
<h2 id="calendar-views">Calendar views · Round 3</h2>
<p>Month, Two Months, Up Next + Month, 3 Days and Week from the lab's made-up fixtures, at 2× for review. Compare with the Calendar Round 3 board.</p>
<article>${views.map(id=>`<div><p>${id}</p>${picture('calendar/'+id)}</div>`).join('')}</article>
<h2 id="pairs">${records.length} paired captures</h2>
<p>Studio appears first, followed by Display. Mean difference uses the largest absolute RGB channel difference per pixel on a 0–255 scale.</p>
${records.map(({name,resource,size,pixels})=>`<section><p>${escape(name)} · ${escape(resource)} · ${escape(size)} <small>Mean difference ${pixels.meanDelta.toFixed(2)}</small></p><article>${picture(name+'-studio')}${picture(name+'-display')}</article></section>`).join('')}`)
