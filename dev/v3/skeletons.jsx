// Loading skeletons board (doc 30, HAK-282): every built-in with inputs, bound and waiting for its first report, then
// given its data. Isolated page for dev/v3/skeletons.mjs only.
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { WidgetV3, previewResources } from '@haku/renderer-react/v3'
import { previewData, standardRegistry } from '@haku/contracts/v3'
import '@haku/renderer-react/v3.css'
const root = createRoot(document.getElementById('root'))
let deliver = () => {}
window.deliver = () => deliver()
function Tile({manifest,footprint,theme,arrived,motion}) {
  const [cols,rows] = footprint.split('x').map(Number)
  const width = cols*80-8, height = rows*80-8
  const data = previewData(manifest,footprint,standardRegistry)
  // Waiting: bound, no report yet. Arrived: the preview's own resources, with every action, as a live binding would be.
  const ready = previewResources(manifest,data,standardRegistry)
  const resources = arrived ? ready : Object.fromEntries(Object.entries(ready).map(([alias,resource])=>
    [alias,{...resource,availability:'loading',report:null}]))
  return <figure style={{margin:0}}>
    <div style={{width,height}}><WidgetV3 manifest={manifest} footprint={footprint} resources={resources} settings={data.settings}
      env={{width,height,zoom:100,pitch:80,theme,keyColor:'#28C697',locale:'en-GB',now:data.now,timeZone:data.timeZone,
        lowPower:motion==='off',reducedMotion:motion==='reduced'}}/></div>
  </figure>
}
function Board({manifests,theme,motion}) {
  const [arrived,setArrived] = useState(false)
  deliver = () => setArrived(true)
  const light = theme==='light'
  return <main style={{padding:'28px 36px',width:1400,boxSizing:'border-box',background:light?'#e8e8eb':'#101113',color:light?'#19191c':'#f6f6f8'}}>
    <div style={{fontSize:24,letterSpacing:'-.5px'}}>Haku  /  v3 loading skeletons · {theme}</div>
    <p style={{opacity:.7,margin:'6px 0 20px'}}>Every built-in with inputs, bound and waiting for its first report (doc 30).</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:'22px 22px',alignItems:'flex-start'}}>
    {manifests.flatMap(manifest=>manifest.layouts.map(({footprint})=>
      <Tile key={manifest.key+footprint} {...{manifest,footprint,theme,arrived,motion}}/>))}
    </div>
  </main>
}
window.skeletons = ({manifests,theme,motion}) => {
  document.body.style.cssText = 'margin:0;font:500 14px system-ui,sans-serif'
  root.render(<Board key={theme+motion} {...{manifests,theme,motion}}/>)
}
