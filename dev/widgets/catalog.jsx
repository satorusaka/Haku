// The catalog board (doc 30, HAK-279): every built-in at every size, drawn from its own preview, as Studio's catalog
// will show it. Isolated page for dev/widgets/catalog.mjs only.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { WidgetPreview, inspectLayout } from '@haku/renderer-react/widgets'
import { previewData, standardRegistry, widgetFootprintCorners, widgetFootprintLabel, isFootprintRange } from '@haku/contracts/widgets'
import '@haku/renderer-react/widgets.css'
const root = createRoot(document.getElementById('root'))
window.inspectTiles = () => Array.from(document.querySelectorAll('article.hw'),el=>({
  title:el.getAttribute('aria-label'), footprint:el.dataset.footprint, ...inspectLayout(el),
}))
window.catalog = ({manifests,theme}) => {
  const light = theme==='light'
  document.body.style.cssText = 'margin:0;font:500 14px system-ui,sans-serif;background:'+(light?'#e8e8eb;color:#19191c':'#101113;color:#f6f6f8')
  return root.render(<main style={{padding:'28px 36px',width:1400,boxSizing:'border-box'}}>
    <div style={{fontSize:24,letterSpacing:'-.5px'}}>Haku  /  catalog · {theme}</div>
    <p style={{opacity:.7,margin:'6px 0 20px'}}>Every built-in at every size, from its own preview data (doc 30). Nothing here is bound to a device.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:'28px 36px',alignItems:'flex-start'}}>
    {manifests.map(manifest=><section key={manifest.key} data-catalog={manifest.key}>
      <div style={{fontSize:14,marginBottom:10}}>{manifest.title} <span style={{opacity:.5,fontSize:12}}>{manifest.key}</span></div>
      <div style={{display:'flex',gap:14,alignItems:'flex-end',flexWrap:'wrap',maxWidth:1320}}>
      {manifest.layouts.flatMap(layout=>widgetFootprintCorners(layout.footprint).map(footprint=>({...layout,footprint,range:isFootprintRange(layout.footprint)?layout.footprint:undefined}))).map(({footprint,orientation,size,range})=>{
        const {width,height,scale} = boardSize(footprint,orientation,size)
        const generated = previewData(manifest,footprint,standardRegistry).generated
        return <figure key={footprint+(size??'')+(orientation??'')} style={{margin:0}} data-generated={generated.join(',') || undefined}>
          <div style={{width:width*scale,height:height*scale}}><div style={{width,height,transform:`scale(${scale})`,transformOrigin:'0 0'}}>
            <WidgetPreview manifest={manifest} footprint={footprint}
              env={{width,height,zoom:100,pitch:80,theme:light?'light':'dark',keyColor:'#28C697',locale:'en-GB',...(orientation?{orientation}:{})}}/></div></div>
          <figcaption style={{opacity:.55,fontSize:11,marginTop:5}}>{footprint === 'page' ? ['page',size,orientation].filter(Boolean).join(' · ') : footprint.replace('x',' × ')}{range?' · '+widgetFootprintLabel(range):''}{generated.length?' · generated '+generated.join(', '):''}</figcaption>
        </figure>
      })}
      </div>
    </section>)}
    </div>
  </main>)
}

/** A tile's size on the 80 px grid, or a Full Page at a display of its size class (doc 32: Pi, iPad, 1080p), drawn small. */
export function boardSize(footprint, orientation, size = 'regular') {
  if (footprint === 'page') {
    const [long, short] = size === 'compact' ? [860, 480] : size === 'expanded' ? [1920, 1080] : [1180, 820]
    const [width, height] = orientation === 'portrait' ? [short, long] : [long, short]
    return {width, height, scale: 472 / Math.max(width, height)}
  }
  const [cols,rows] = footprint.split('x').map(Number)
  return {width:cols*80-8,height:rows*80-8,scale:1}
}
