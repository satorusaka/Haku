// Collects what the page draws into src/generated: the widgets it names, their capabilities, and the icons they use.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readIconCatalog } from '@haku/contracts/icon-catalog'
import { caption, gauge, input, preview, stack, value, widget } from 'haku-sdk/widgets'
import { json, released, repository, site, source, usedBy, type Manifest, type Widgets } from './widgets.ts'

const used = usedBy(),
  all: Widgets = json(new URL('src/extension-widgets.json', site))
for (const manifest of json<Manifest[]>(new URL('apps/server/src/v1/modules/widgets/builtins.json', repository)))
  all.widgets[manifest.key] = manifest
for (const name of ['feeds', 'immich']) {
  const { widgets, capabilities } = released(new URL(`extensions/${name}/release/`, repository))
  Object.assign(all.widgets, widgets)
  Object.assign(all.capabilities, capabilities)
}
// The Full Page Weather's complications are made from these two.
const complications = ['haku.sunset', 'haku.outside-temperature']
const widgets = Object.fromEntries(Object.entries(all.widgets).filter(([key]) => used(key) || complications.includes(key)))

// The example in "Write your own extension", compiled with the SDK. Keep it in step with the code on the page.
const sensor = input('sensor', 'sensor.number.v1'),
  reading = sensor.field('value')
widgets['demo.humidity'] = JSON.parse(
  JSON.stringify(
    preview(
      widget('demo.humidity', '1.0.0', 'Humidity', [sensor], {
        '2x2': stack(
          { axis: 'vertical', align: 'stretch', gap: 6, fill: true },
          caption('Humidity'),
          gauge(reading, { in: [0, 100], style: 'arc', center: { digits: 0 } }),
        ),
        '4x1': stack(
          { axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
          stack(
            { axis: 'horizontal', align: 'baseline', justify: 'between' },
            caption('Humidity'),
            value(reading, { unit: '%', digits: 0 }),
          ),
          gauge(reading, { in: [0, 100], style: 'ticks', count: 48 }),
        ),
      }),
      { at: '2026-12-12T10:09:30', zone: 'Asia/Singapore', reports: { sensor: { value: 58, unit: '%', digits: 0 } } },
    ),
  ),
)

// Any word in the widgets, the page or the renderer that is also an icon's name. A few extra icons cost less than a missing one.
const text = JSON.stringify(widgets) + source() + readFileSync(new URL('packages/renderer-react/src/widgets/index.tsx', repository), 'utf8')
const words = new Set(text.match(/[a-z0-9_]+/g)),
  icons = Object.fromEntries(Object.entries(readIconCatalog().icons).filter(([name]) => words.has(name)))

const generated = new URL('src/generated/', site)
mkdirSync(generated, { recursive: true })
writeFileSync(new URL('data.json', generated), JSON.stringify({ widgets, capabilities: all.capabilities }))
writeFileSync(new URL('icons.json', generated), JSON.stringify(icons))
console.log(`${Object.keys(widgets).length} widgets, ${Object.keys(icons).length} icons`)
