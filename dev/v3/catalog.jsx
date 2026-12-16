// The v3 catalog board (doc 30, HAK-279): every built-in at every size, drawn from its own preview, as Studio's catalog
// will show it. Isolated page for dev/v3/catalog.mjs only.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { WidgetPreview, inspectLayout } from '@haku/renderer-react/v3'
import { previewData, standardRegistry } from '@haku/contracts/v3'
import '@haku/renderer-react/v3.css'
const root = createRoot(document.getElementById('root'))
window.inspectTiles = () => Array.from(document.querySelectorAll('article.hv3'),el=>({
  title:el.getAttribute('aria-label'), footprint:el.dataset.footprint, ...inspectLayout(el),
}))
window.catalog = ({manifests,theme}) => {
  const light = theme==='light'
  document.body.style.cssText = 'margin:0;font:500 14px system-ui,sans-serif;background:'+(light?'#e8e8eb;color:#19191c':'#101113;color:#f6f6f8')
  return root.render(<main style={{padding:'28px 36px',width:1400,boxSizing:'border-box'}}>
    <div style={{fontSize:24,letterSpacing:'-.5px'}}>Haku  /  v3 catalog · {theme}</div>
    <p style={{opacity:.7,margin:'6px 0 20px'}}>Every built-in at every size, from its own preview data (doc 30). Nothing here is bound to a device.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:'28px 36px',alignItems:'flex-start'}}>
    {manifests.map(manifest=><section key={manifest.key} data-catalog={manifest.key}>
      <div style={{fontSize:14,marginBottom:10}}>{manifest.title} <span style={{opacity:.5,fontSize:12}}>{manifest.key}</span></div>
      <div style={{display:'flex',gap:14,alignItems:'flex-end',flexWrap:'wrap',maxWidth:1320}}>
      {manifest.layouts.map(({footprint})=>{
        const [cols,rows] = footprint.split('x').map(Number)
        const width = cols*80-8, height = rows*80-8
        const generated = previewData(manifest,footprint,standardRegistry).generated
        return <figure key={footprint} style={{margin:0}} data-generated={generated.join(',') || undefined}>
          <div style={{width,height}}><WidgetPreview manifest={manifest} footprint={footprint}
            env={{width,height,zoom:100,pitch:80,theme:light?'light':'dark',keyColor:'#28C697',locale:'en-GB'}}/></div>
          <figcaption style={{opacity:.55,fontSize:11,marginTop:5}}>{footprint.replace('x',' × ')}{generated.length?' · generated '+generated.join(', '):''}</figcaption>
        </figure>
      })}
      </div>
    </section>)}
    </div>
  </main>)
}
