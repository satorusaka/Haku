// The More drawer (HAK-143, ADR-039) on the reference 800 × 480 page. Tap More to open it, as a person does; the visual
// test taps through to each page with real pointer clicks, so focus shows as it does after a touch.
// /display/fixture?drawer&theme=solid-dark (solid-light, glass-dark, glass-light) &page=root|list|long|one|track
//   root, list, long: Climate 4×2, whose drawer has Mode (six options: a select row and a list page that fits), Fan (ten:
//   a list page that scrolls to the current one) and the swing pair; one: a fan whose one-row drawer opens on its list;
//   track: a unit with five modes and four fan speeds, so both draw as tracks with a sliding, draggable thumb.
// Add &paged to mount the drawer's widget inside the Display pager with a second page.
import { useState, type ReactNode } from 'react'
import type { V2WidgetPackage } from '@haku/contracts'
import { bind, Choice, HStack, Label, More, Section, setting, Spacer, Title, VStack } from '@haku/sdk'
import builtins from '@haku/sdk/builtins'
import { HomeFixture, type Tile } from './home-fixture.tsx'
import { Pager, usePaging } from './pager.tsx'
import type { Theme } from './templates-fixture.tsx'

export type DrawerPage = 'root' | 'list' | 'long' | 'one' | 'track'

const climate = {
  isOn: true, mode: 'cool', modes: ['off', 'auto', 'heat', 'cool', 'heat_cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
  min: 16, max: 30, step: 0.5, fanMode: 'high', fanModes: ['auto', 'quiet', 'low', 'medium', 'high', 'turbo', 'sleep', 'natural', 'strong', 'silent'],
  swing: 'vertical', swingModes: ['off', 'vertical', 'both', 'up', 'down'], swingHorizontal: 'off', swingHorizontalModes: ['off', 'horizontal', 'left', 'center', 'right'],
}
const climateTile: Tile = {
  name: 'Climate 4x2', col: 1, row: 2, cols: 4, rows: 2, pkg: builtins.climate.package, input: 'climate', value: climate, label: 'Living Room',
  actions: ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal'],
}

const trackTile: Tile = {
  ...climateTile, value: { ...climate, modes: ['off', 'auto', 'heat', 'cool', 'dry', 'fan_only'], fanMode: 'medium', fanModes: ['auto', 'low', 'medium', 'high'],
    swing: 'up_down_auto', swingModes: ['off', 'up_down_auto', 'highest', 'middle', 'lowest'], swingHorizontal: 'center_center',
    swingHorizontalModes: ['off', 'left_right_auto', 'left_left', 'center_center', 'right_right'] },
}

/** A fan whose presets don't fit on the tile: its drawer is one long choice. */
const fan: V2WidgetPackage = {
  formatVersion: 2, key: 'fixture.fan', release: '1.0.0', title: 'Fan', inputs: { x: { capability: 'control.mode.v1' } },
  settings: { label: { kind: 'text', label: 'Name', default: 'Bedroom fan' } },
  layouts: [{ footprint: '2x2', root: VStack([HStack([Title(setting('label'), { lines: 1 }), Spacer(), More()]), Spacer(), Label(bind('x.mode'), { lines: 1 })]) }],
  drawer: { sections: [Section('Preset', [Choice('Preset', 'x', 'setMode', bind('x.mode'), 'x.modes')])] },
}
const fanTile: Tile = {
  name: 'Bedroom fan', col: 1, row: 2, cols: 2, rows: 2, pkg: fan, label: 'Bedroom fan', actions: ['setMode'],
  value: { mode: 'sleep', modes: ['normal', 'eco', 'sleep', 'nature', 'breeze', 'turbo', 'quiet', 'boost'] },
}

export function DrawerFixture({ theme, page, paged }: { theme: Theme; page: DrawerPage; paged?: boolean }) {
  const home = <HomeFixture theme={theme} tiles={[page === 'one' ? fanTile : page === 'track' ? trackTile : climateTile]} />
  return paged ? <DrawerPager>{home}</DrawerPager> : home
}

const order = ['drawer', 'next']

function DrawerPager({ children }: { children: ReactNode }) {
  const [position, navigate] = useState(0)
  const paging = usePaging({ order, position, live: true, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, navigate })
  return <main className="react-display" {...paging.handlers}>
    <Pager ref={paging.pager} panes={paging.panes} order={order} onSettled={paging.settled}
      render={view => view === 'drawer' ? children : <section aria-label="Next page">Next page</section>} />
  </main>
}
