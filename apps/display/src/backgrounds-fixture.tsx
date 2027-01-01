import { useState } from 'react'
import { generateGrid, type V1Background, type V1Configuration } from '@haku/contracts'
import { DisplayGrid, DisplaySurface, defaultDisplayStyle, type Appearance, type ImageFilter, type Surface } from '@haku/renderer-react'

// A stand-in for an uploaded photo, so the fixture needs no server: a dusk sky over hills.
const photo = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 768">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#20304f"/><stop offset=".6" stop-color="#d9826b"/><stop offset="1" stop-color="#f3c58d"/></linearGradient></defs>
<rect width="1280" height="768" fill="url(#s)"/><circle cx="900" cy="470" r="70" fill="#ffe3b0"/>
<path d="M0 560 Q320 430 640 540 T1280 500 V768 H0Z" fill="#3b3550"/><path d="M0 650 Q400 560 820 640 T1280 620 V768 H0Z" fill="#1d1b2a"/></svg>`)

// The same view at night, for a slideshow of two.
const night = photo.replace('%2320304f', '%23060a18').replace('%23d9826b', '%23223a66').replace('%23f3c58d', '%235a7fa8')

const filtered = (filter: ImageFilter): V1Background => ({
  type: 'image', imageId: '00000000-0000-4000-8000-0000000000a1', fit: 'fill', focus: { x: 0.7, y: 0.6 }, dim: 0, blur: 0, filter,
})
const backgrounds: { name: string; background: V1Background }[] = [
  { name: 'Solid', background: { type: 'solid', color: '#14324a' } },
  { name: 'Image, fill, 30% dim', background: { type: 'image', imageId: '00000000-0000-4000-8000-0000000000a1', fit: 'fill', focus: { x: 0.7, y: 0.6 }, dim: 30, blur: 0 } },
  { name: 'Image, fill, 40% blur (Studio preview)', background: { type: 'image', imageId: '00000000-0000-4000-8000-0000000000a1', fit: 'fill', focus: { x: 0.7, y: 0.6 }, dim: 0, blur: 40 } },
  ...(['paper', 'glass', 'halftone', 'dither', 'cmyk'] as const).map(preset => ({ name: `Image, ${preset}`, background: filtered({ preset, amount: 50, colors: 'image' }) })),
  ...(['halftone', 'dither'] as const).map(preset => ({ name: `Image, ${preset} in the key colour`, background: filtered({ preset, amount: 50, colors: 'key' }) })),
  { name: 'Mesh gradient', background: { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 } },
  { name: 'Grain gradient', background: { type: 'shader', preset: 'grainGradient', colors: null, speed: 1 } },
  { name: 'Warp', background: { type: 'shader', preset: 'warp', colors: null, speed: 1 } },
  { name: 'Dot orbit', background: { type: 'shader', preset: 'dotOrbit', colors: ['#0b0c0e', '#54d8f4', '#e8a33d'], speed: 1 } },
]
const photos: V1Background = {
  type: 'photos', source: { integrationId: '00000000-0000-4000-8000-0000000000a2', show: 'collections', picks: [{ kind: 'favourites', label: 'Favourites' }] },
  order: 'shuffle', interval: 300, orientation: 'match', dim: 0, blur: 0, filter: { preset: 'halftone', amount: 50, colors: 'image' },
}
const profile = generateGrid({ widthCssPx: 480, heightCssPx: 288 })!
const page: V1Configuration['pages'][number] = {
  id: 'backgrounds', name: 'Backgrounds', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } },
}

/**
 * Every background kind (HAK-127), image blur as Studio previews it each image filter (HAK-838) and a playing photo with one (HAK-839): `/display/fixture?backgrounds`, with `&light` for the light appearance, `&glass` for
 * the glass surface and `&lowPower` for still shaders and the smallest image.
 */
export function BackgroundsFixture({ appearance = 'dark', surface = 'solid', lowPower = false }: { appearance?: Appearance; surface?: Surface; lowPower?: boolean }) {
  const [next, setNext] = useState(false)
  const style = { ...defaultDisplayStyle, appearance, surface, lowPower }
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, max-content)', gap: 16, padding: 16, background: '#000' }}>
    {backgrounds.map(({ name, background }) => <figure key={name} style={{ margin: 0 }}>
      <figcaption style={{ color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>{name}</figcaption>
      <DisplaySurface style={style}>
        <DisplayGrid page={{ ...page, background }} profile={profile} layout={page.layouts.landscape} imageUrl={() => photo} blurInBrowser renderWidget={() => null} />
      </DisplaySurface>
    </figure>)}
    <figure style={{ margin: 0 }}>
      <button type="button" onClick={() => setNext(!next)} style={{ display: 'block', color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>Photos, halftone: next</button>
      <DisplaySurface style={style}>
        <DisplayGrid page={{ ...page, background: photos }} profile={profile} layout={page.layouts.landscape} photo={{ src: next ? night : photo, playing: true }} renderWidget={() => null} />
      </DisplaySurface>
    </figure>
  </div>
}
