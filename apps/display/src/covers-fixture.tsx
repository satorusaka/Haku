import { useState } from 'react'
import { DisplayBackground, DisplaySurface, HakuIcon, defaultDisplayStyle } from '@haku/renderer-react'
import { CoverLayer, CoverPill, HandleBar, type CoverMotion } from './cover-layer.tsx'

// /display/fixture?covers draws the cover gestures (doc 35, HAK-383) over a wallpaper: a Doorbell event arrives as the
// in-use pill; tap it for the full plain cover, swipe up from the bottom edge to close it, or swipe the pill up to
// dismiss. &light uses the light theme, &resting opens the cover at once (the display was idle), &critical shows the
// alarm cover with no swipe zone, &reduced uses reduced motion. &notice adds a status notice, which keeps clear of the pill
// (HAK-751).

export function CoversFixture({ light, resting, critical, notice, motion }: { light: boolean; resting: boolean; critical: boolean; notice: boolean; motion: CoverMotion }) {
  const [state, setState] = useState<'pill' | 'cover' | 'closed'>(resting || critical ? 'cover' : 'pill')
  const appearance = light ? 'light' : 'dark'
  const title = critical ? 'Smoke alarm' : 'Doorbell'
  const source = critical ? 'Kitchen' : 'Front door'
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance, keyColor: '#54d8f4' }}>
    <main data-hd-ui={appearance} style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <DisplayBackground background={{ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }} screenCssPx={{ width: innerWidth, height: innerHeight }} imageUrl={() => ''} />
      </div>
      <p style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', margin: 0, color: '#fff', font: '200 160px/1 "Google Sans Flex Variable", system-ui' }}>11:55</p>
      {state === 'closed' && <button type="button" style={{ position: 'absolute', bottom: 16, left: 16 }} onClick={() => setState('pill')}>Ring again</button>}
      <CoverLayer id={state === 'cover' ? 'doorbell' : undefined} motion={motion} cover={state === 'cover' ? <>
        <section className="plain-cover" data-critical={critical || undefined} role={critical ? 'alertdialog' : 'dialog'} aria-label={title}>
          <p className="plain-cover-kind">{title}</p>
          <h1>{source}</h1>
          {critical && <p className="plain-cover-detail">Check the kitchen now.</p>}
        </section>
        {!critical && <HandleBar onClose={() => setState('closed')} />}
      </> : null} />
      <div className="react-display-notices">
        {state === 'pill' && <CoverPill kind={critical ? 'safety.smoke' : 'doorbell'} title={title} source={source} motion={motion} onOpen={() => setState('cover')} onDismiss={() => setState('closed')} />}
        {notice && <div className="react-display-status" role="status" data-kind="mismatch">
          <button type="button" className="react-display-status-action">Screen size changed 832 × 804 vs 832 × 796<HakuIcon name="chevron_right" width={16} height={16} /></button></div>}
      </div>
    </main>
  </DisplaySurface>
}
