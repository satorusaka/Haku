// /display/fixture?shaderThumbs (&light) draws each shader preset still, at the Studio picker's thumbnail size, in the
// default key colours. Studio's shader picker shows these as pictures (apps/studio-web/src/features/backgrounds/shaders),
// so it doesn't run four live shaders beside the canvas. To regenerate, screenshot each [data-shader] at 2× in both
// appearances and save it as a 320 × 180 WebP named <preset>-<dark|light>.webp.
import { v1ShaderPresets } from '@haku/contracts'
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'

export function ShaderThumbs({ appearance }: { appearance: 'dark' | 'light' }) {
  const style = { ...defaultDisplayStyle, appearance, lowPower: true }
  return <div style={{ display: 'flex', gap: 8, padding: 8, background: '#000' }}>
    {v1ShaderPresets.map(preset => <div key={preset} data-shader={preset} style={{ position: 'relative', width: 240, height: 135, overflow: 'hidden' }}>
      <DisplaySurface style={style}>
        <div style={{ position: 'absolute', inset: 0 }}>
          <DisplayBackground background={{ type: 'shader', preset, colors: null, speed: 1 }} screenCssPx={{ width: 240, height: 240 }} />
        </div>
      </DisplaySurface>
    </div>)}
  </div>
}
