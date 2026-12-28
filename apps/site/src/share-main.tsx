// The pictures that a link to the site shows in chats and on social media. In development only: scripts/share.ts
// saves them to public/share.
import { createRoot } from 'react-dom/client'
import { MeshGradient } from '@paper-design/shaders-react'
import '@fontsource-variable/inter'
import './coss.css'
import './site.css'
import './share.css'
import './builtins-data'
import './home-data'
import { built } from './extensions'
import { Mark } from './frame'
import { Thumb } from './gallery'
import { PageBackground, Scaled, Tiles, defaultLook, heightFor, photoOf, song, type PageSpec } from './haku'

const page: PageSpec = {
  id: 'share',
  name: 'Home',
  background: { type: 'photos' },
  photo: photoOf('japan-marina', 'Enoshima'),
  tiles: [
    { w: 'rail-clock', at: [0, 0, 4, 3] },
    { w: 'daily', at: [4, 0, 4, 3] },
    { w: 'media', at: [8, 0, 4, 4], report: song(0) },
    { w: 'up-next', at: [0, 3, 4, 4], days: true },
    { w: 'lamp', at: [4, 3, 2, 4] },
    { w: 'icon-switch', at: [6, 3, 2, 2], set: { label: 'Coffee machine', icon: 'coffee_maker' } },
    { w: 'garage', at: [6, 5, 2, 2] },
    { w: 'climate', at: [8, 4, 4, 3] },
  ],
}

function Display({ width }: { width: number }) {
  const W = 1040,
    H = heightFor(12, 7, W, 20)
  return (
    <div className="bezel">
      <div className="screen" style={{ width, height: (H * width) / W }}>
        <Scaled width={W} height={H} scale={width / W}>
          <div style={{ position: 'absolute', inset: 0 }}>
            <PageBackground page={page} look={defaultLook} width={W} height={H} paused />
          </div>
          <Tiles page={page} tiles={page.tiles} cols={12} rows={7} look={defaultLook} width={W} pad={20} inert />
        </Scaled>
      </div>
    </div>
  )
}

const wall: [w: string, size: [number, number]][][] = [
  [['to-do', [4, 4]], ['daily', [4, 3]], ['words', [4, 2]]],
  [['media', [4, 4]], ['rail-clock', [4, 3]], ['shopping', [4, 4]]],
  [['climate', [4, 4]], ['photos', [4, 4]], ['month', [4, 3]]],
]
function Wall() {
  return (
    <div className="share-wall">
      {wall.map((column, i) => (
        <div key={i}>
          {column.map(([w, size]) => (
            <Thumb key={w} w={w} id={'share.' + w} size={size} look={defaultLook} width={260} live={false} />
          ))}
        </div>
      ))}
    </div>
  )
}
function Logos() {
  return (
    <div className="share-logos">
      {built
        .filter(extension => extension.logo)
        .slice(0, 15)
        .map(extension => (
          <div key={extension.slug}>
            <img src={extension.logo!} alt="" />
          </div>
        ))}
    </div>
  )
}

const covers = {
  home: { title: 'Self-hosted smart displays', colors: ['#12241f', '#1f6a55', '#0d1b2a', '#2b6f8f'], art: <Display width={800} /> },
  widgets: { title: 'Widgets', colors: ['#1a1630', '#4b3f8f', '#0f1424', '#2b6f8f'], art: <Wall /> },
  extensions: { title: 'Extensions', colors: ['#0f1c2b', '#235a86', '#101423', '#1f6a55'], art: <Logos /> },
}
const name = (new URLSearchParams(location.search).get('cover') ?? 'home') as keyof typeof covers
const { title, colors, art } = covers[name]

createRoot(document.getElementById('app')!).render(
  <div className={'share share-' + name}>
    <MeshGradient speed={0} frame={24000} colors={[...colors, '#0b0c0e']} distortion={0.85} swirl={0.18} scale={1.15} style={{ position: 'absolute', inset: 0 }} />
    <div className="share-text">
      <div className="share-brand">
        <Mark size={60} />
        Haku
      </div>
      <h1>{title}</h1>
    </div>
    <div className="share-art">{art}</div>
  </div>,
)
