import { assetSource } from '../../packages/browser/src/v3/dev-assets.ts'
// Isolated review board only. No example imports or version dispatch in either application.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { defaultDisplayStyle, StyledSurface, WidgetV2 } from '@haku/renderer-react'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/style.css'
import '@haku/renderer-react/v3.css'
import builtins from '@haku/sdk/builtins'
const root = createRoot(document.getElementById('root'))
window.inspectTiles = () => Array.from(document.querySelectorAll('article.hv3'),el=>({
  title:el.getAttribute('aria-label'), footprint:el.dataset.footprint, ...inspectLayout(el),
}))
window.board = ({fixtures,clock,zone,manifests,theme,registry,zoom}) => {
  const light = theme==='light'
  const now = new Date(clock)
  document.body.style.cssText = 'margin:0;font:500 14px "Geist Variable",sans-serif;background:'+(light?'#e8e8eb;color:#19191c':'#101113;color:#f6f6f8')
  const fixture = {readout:'temp',light:'light',climate:'climate-reference',media:'media',calendar:'round3',blind:'blind-reference'}
  const keyColor = theme==='tinted'?'#28C697':'#54d8f4'
  function tile(name,footprint,version) {
    const id = fixture[name]
    const original = Object.values(builtins).find(x=>x.package.key==='haku.'+name)
    const pkg = original.package
    const key = Object.keys(pkg.inputs)[0]
    const resource = fixtures.find(x=>x.id===id) ?? fixtures.find(x=>x.id===(name==='calendar'?'days':name))
    const [cols,rows] = footprint.split('x').map(Number)
    // Reference profile is 800 × 480, with a 12 px inset and 8 px gutter.
    const width = 78.4*zoom/100*cols-8, height = (464/6)*zoom/100*rows-8
    const env = {zoom,width,height,now:+now,timeZone:zone,theme:light?'light':'dark',tinted:theme==='tinted',keyColor}
    const manifest = manifests[name]
    const settings = original.preview?.settings ?? {}
    const resources = {[Object.keys(manifest.inputs)[0]]:{complete:true,...resource}}
    const style = {...defaultDisplayStyle,appearance:env.theme,rendering:env.tinted?'tinted':'fullColor',
      keyColor,cellPitch:defaultDisplayStyle.cellPitch*zoom/100}
    const widget = {id,definitionId:id,settings,bindings:{[key]:id}}
    const state = {instanceId:id,availableActions:resource.actions.map(action=>({inputKey:key,action})),
      inputs:{[key]:{availability:'ready',receivedAt:clock,value:resource.report}}}
    const shared = Object.fromEntries(Object.entries(settings).filter(([k])=>Object.hasOwn(manifest.settings,k)))
    return <div key={version} data-review-version={version} style={{position:'relative',width,height}}>
      {version===3 ? <WidgetV3 resolveAsset={assetSource} {...{manifest,footprint,resources,env,registry}} settings={shared} onIntent={async()=>{}}/> :
        <StyledSurface style={style}><div style={{position:'relative',width,height}}>
          <WidgetV2 {...{widget,cols,rows,style,state,now}} manifest={pkg} locale="en-GB" capabilities={registry}/>
        </div></StyledSurface>}
    </div>
  }
  return root.render(<main style={{padding:'30px 38px',width:1260,boxSizing:'border-box'}}>
    <div style={{fontSize:26,letterSpacing:'-.6px'}}>Haku  /  UI foundations · {theme} · {zoom}%</div>
    <p style={{opacity:.78}}>Left to right within each pair · v2 reference and v3 candidate. Calendar uses Round 3. Tinted finish follows v3.</p>
    {Object.entries(manifests).map(([name,manifest])=><section key={name} style={{borderTop:'1px solid #8885',padding:'18px 0 24px'}}>
      <div style={{fontSize:19,marginBottom:14}}>{manifest.title}</div>
      <div style={{display:'flex',gap:24,alignItems:'flex-start',flexWrap:'wrap'}}>
      {manifest.layouts.map(({footprint})=><div key={footprint} data-review-widget={name} data-review-footprint={footprint}>
        <div style={{opacity:.65,fontSize:12,marginBottom:8}}>{footprint.replace('x',' × ')} · {name==='calendar'?'v3':'v2 / v3'}</div>
        <div style={{display:'flex',gap:12}}>{(name==='calendar'?[3]:[2,3]).map(version=>tile(name,footprint,version))}</div>
      </div>)}
      </div>
    </section>)}
  </main>)
}
