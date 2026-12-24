// Draws one of the guide's widgets at the sizes its picture shows. draw.mjs photographs it.
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import type { WidgetManifest, WidgetRegistry } from '@haku/contracts/widgets'
import { registerIcons, type IconData } from '@haku/renderer-react'
import { WidgetPreview, samplePhoto } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'

const pitch = 80, gap = 8
const pages: Record<string, [number, number]> = { page: [800, 480], 'page/portrait': [360, 640] }
let root: Root | undefined

Object.assign(window, {
  registerIcons: (icons: Record<string, IconData>) => registerIcons(icons),
  drawExample({ manifest, registry, sizes, theme, picture }: { manifest: WidgetManifest; registry: WidgetRegistry; sizes: string[]; theme: 'dark' | 'light'; picture: string }) {
    samplePhoto.src = picture
    root ??= createRoot(document.getElementById('app')!)
    flushSync(() => root!.render(<div id="picture" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16, padding: 24, width: 'max-content', maxWidth: 720 }}>
      {sizes.map(size => {
        const [columns = 0, rows = 0] = size.split('x').map(Number)
        const [width, height] = pages[size] ?? [columns * pitch - gap, rows * pitch - gap]
        return <div key={size} style={{ width, height }}>
          <WidgetPreview key={`${manifest.key}${theme}`} manifest={manifest} footprint={size.split('/')[0]!} registry={registry} resolveAsset={() => picture}
            env={{ width, height, zoom: 100, pitch, theme, tinted: false, keyColor: '#28C697', locale: 'en-GB', hourCycle: 'h23' }} />
        </div>
      })}
    </div>))
  },
})
