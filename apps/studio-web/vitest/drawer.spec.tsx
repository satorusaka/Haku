// The More drawer (HAK-143): the widget lists rows as data and the system draws them in a centred dialog. A choice of up
// to five options is a segmented track; more, and each half of a pair, is a select row that opens a list page.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { V2Drawer, V2DrawerChoice, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type LightFeedback, type WidgetIntent } from '@haku/renderer-react'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const choice = (label: string, action: string, field: string, list: string, extra: Partial<V2DrawerChoice> = {}): V2DrawerChoice =>
  ({ kind: 'choice', label, input: 'climate', action, value: { bind: `climate.${field}` }, options: { bind: `climate.${list}` }, ...extra })
const climateDrawer: V2Drawer = { sections: [
  { label: 'Mode', rows: [choice('Mode', 'setMode', 'mode', 'modes', { where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] }, labels: { fan_only: 'Fan' } })] },
  { label: 'Fan', rows: [choice('Fan', 'setFanMode', 'fanMode', 'fanModes', { labels: { medium: 'Mid' } })] },
  { label: 'Swing', rows: [{ kind: 'pair', rows: [choice('Up/down', 'setSwing', 'swing', 'swingModes'), choice('Left/right', 'setSwingHorizontal', 'swingHorizontal', 'swingHorizontalModes')] }] },
] }
const allActions = ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal']
const report = {
  isOn: true, current: 24, target: 22, min: 16, max: 30, step: 0.5, mode: 'cool', modes: ['off', 'auto', 'cool', 'dry', 'fan_only', 'heat'], action: 'cooling',
  fanMode: 'auto', fanModes: ['auto', 'low', 'medium', 'high'],
  swing: 'auto', swingModes: ['auto', 'up', 'middle', 'down', 'swing', 'off'],
  swingHorizontal: 'center', swingHorizontalModes: ['left', 'center', 'right'],
}

function mount(options: { drawer?: V2Drawer; root?: V2WidgetNode; value?: Record<string, unknown>; inert?: boolean; feedback?: LightFeedback; availability?: 'ready' | 'stale'; actions?: string[]
  /** Declared settings beside the name, and the Owner's saved values. */
  settings?: { declared: V2WidgetPackage['settings']; saved: Record<string, unknown> } } = {}) {
  const root = options.root ?? { type: 'stack', axis: 'horizontal', children: [{ type: 'text', role: 'title', text: { bind: 'setting.label' } }, { type: 'spacer' }, { type: 'more' }] }
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.climate', release: '1.0.0', title: 'Climate', inputs: { climate: { capability: 'climate.control.v1' } },
    settings: { label: { kind: 'text', label: 'Name', default: 'Living Room' }, ...options.settings?.declared }, drawer: options.drawer ?? climateDrawer, layouts: [{ footprint: '4x2', root }] }
  const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: (options.settings?.saved ?? {}) as DisplayWidget['settings'], bindings: { climate: id(3) } }
  const intents: WidgetIntent[] = []
  const draw = (value: Record<string, unknown>, feedback = options.feedback, availability = options.availability ?? 'ready') =>
    <WidgetV2 widget={widget} manifest={manifest} cols={4} rows={2} feedback={feedback} onIntent={options.inert ? undefined : intent => intents.push(intent)}
      state={{ instanceId: widget.id, availableActions: (availability === 'ready' ? options.actions ?? allActions : []).map(action => ({ inputKey: 'climate', action: action as 'setPower' })),
        inputs: { climate: { availability, receivedAt: '2026-12-05T00:00:00.000Z', value: value as never } } }} />
  const view = render(draw(options.value ?? report))
  return { intents, rerender: (value: Record<string, unknown>, feedback?: LightFeedback, availability?: 'ready' | 'stale') => view.rerender(draw(value, feedback, availability)) }
}
const more = () => screen.getByRole('button', { name: 'More settings for Living Room' })
const open = () => { fireEvent.click(more()); return screen.getByRole('dialog') }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('More drawer', () => {
  it('the More button opens a dialog titled with the tile label', () => {
    mount()
    const dialog = open()
    expect(dialog).toHaveAccessibleName('Living Room')
    expect(within(dialog).getByText('Mode')).toBeInTheDocument()
  })

  it('closes with the close button and with Escape', () => {
    mount()
    fireEvent.click(within(open()).getByRole('button', { name: 'Close' }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.keyDown(open(), { key: 'Escape' })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('draws ≤5 options as a radio group and sends a choice at once', () => {
    const { intents } = mount()
    const dialog = open()
    const mode = within(dialog).getByRole('radiogroup', { name: 'Mode' })
    expect(within(mode).getAllByRole('radio').map(radio => radio.textContent)).toEqual(['Auto', 'Cool', 'Dry', 'Fan', 'Heat'])
    fireEvent.click(within(mode).getByRole('radio', { name: 'Dry' }))
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setMode', args: { mode: 'dry' } }])
  })

  it('draws 6 or more options as a select row with a next-page arrow', () => {
    mount()
    const dialog = open()
    const select = within(dialog).getByRole('button', { name: 'Up/down: Auto' })
    expect(select.querySelector('[data-icon="chevron-right"]')).not.toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Left/right: Center' })).toBeInTheDocument()
  })

  it('a full-width select row under its own section name drops the repeated caption; a pair half keeps its own', () => {
    mount({ value: { ...report, modes: ['off', 'auto', 'cool', 'dry', 'fan_only', 'heat', 'heat_cool'] } })
    const dialog = open()
    const mode = within(dialog).getByRole('button', { name: 'Mode: Cool' })
    expect(mode.querySelector('.hd2-drawer-caption')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Up/down: Auto' }).querySelector('.hd2-drawer-caption')).toHaveTextContent('Up/down')
  })

  it('hides a row whose options are empty and a section left with no rows', () => {
    mount({ value: { ...report, fanModes: [] } })
    const dialog = open()
    expect(within(dialog).queryByRole('region', { name: 'Fan' })).toBeNull()
    expect(within(dialog).queryByRole('radiogroup', { name: 'Fan' })).toBeNull()
    expect(within(dialog).getByRole('region', { name: 'Mode' })).toBeInTheDocument()
  })

  it('draws the remaining half of a pair full width', () => {
    mount({ value: { ...report, swingHorizontalModes: [] } })
    const dialog = open()
    const select = within(dialog).getByRole('button', { name: 'Up/down: Auto' })
    expect(select.closest('[data-row]')).toHaveAttribute('data-row', 'choice')
    expect(within(dialog).queryByRole('button', { name: /Left\/right/ })).toBeNull()
  })

  it('hides a row whose action the unit does not take', () => {
    mount({ actions: ['setPower', 'setMode', 'setFanMode'] })
    expect(within(open()).queryByRole('region', { name: 'Swing' })).toBeNull()
  })

  it('hides the More button when no rows are visible', () => {
    mount({ value: { ...report, modes: [], fanModes: [], swingModes: [], swingHorizontalModes: [] } })
    expect(screen.queryByRole('button', { name: /More settings/ })).toBeNull()
  })

  it('does not open from an inert widget, but still draws the glyph', () => {
    mount({ inert: true })
    expect(screen.queryByRole('button', { name: /More settings/ })).toBeNull()
    expect(document.querySelector('[data-more]')).not.toBeNull()
  })

  it('marks a failed row and keeps the others clear', () => {
    mount({ feedback: { failures: { 'climate/setSwing': { message: 'Rejected', tone: 'danger' } }, message: 'Rejected', tone: 'danger' } })
    const dialog = open()
    const failed = within(dialog).getByRole('button', { name: 'Up/down: Auto' }).closest('[data-row]')!
    expect(within(failed as HTMLElement).getByRole('status')).toHaveTextContent('Rejected')
    expect(within(dialog).getAllByRole('status')).toHaveLength(1)
  })

  it('disables every row while the device is unavailable, and stays open', () => { // Review Focus 4
    const { rerender, intents } = mount()
    open()
    rerender(report, undefined, 'stale')
    const dialog = screen.getByRole('dialog')
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).toHaveAttribute('aria-disabled', 'true')
    expect(within(dialog).getByRole('button', { name: 'Up/down: Auto' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Dry' }))
    expect(intents).toEqual([])
    // As the server reports it: no actions while the device is stale. The drawer stays as it was and comes back live.
    expect(document.querySelector('button[data-more]')).not.toBeNull()
    rerender(report)
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Up/down: Auto' })).toBeEnabled()
  })

  it('sends a stepper change still waiting on its debounce when the drawer closes', () => {
    const stepper: V2Drawer = { sections: [{ label: 'Target', rows: [{ kind: 'stepper', label: 'Target', input: 'climate', action: 'setTarget',
      value: { bind: 'climate.target' }, min: 16, max: 30, step: 0.5, unit: '°' }] }] }
    const { intents } = mount({ drawer: stepper })
    const dialog = open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Increase Target' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Increase Target' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setTarget', args: { target: 23 } }])
  })

  it('a toggle asked for in the drawer does not light the tile\'s own switch', () => {
    const root: V2WidgetNode = { type: 'stack', axis: 'horizontal', children: [
      { type: 'toggle', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' }, presentation: 'chip', icon: { name: 'power' } }, { type: 'spacer' }, { type: 'more' }] }
    const feedback: LightFeedback = { intents: { 'climate/setSwing': { inputKey: 'climate', action: 'setSwing', args: { swing: true } } }, requested: true }
    mount({ root, feedback, value: { ...report, isOn: false } })
    expect(screen.getByRole('switch', { name: 'Living Room power' })).toHaveAttribute('aria-checked', 'false')
  })

  it('closes when it has no rows left, and does not reopen by itself when they return', () => {
    const { rerender } = mount()
    open()
    rerender({ ...report, modes: [], fanModes: [], swingModes: [], swingHorizontalModes: [] })
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(report)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the raw value and lights nothing when the current value is not offered', () => { // Review Focus 5
    mount({ value: { ...report, swing: 'turbo', mode: 'eco' } })
    const dialog = open()
    expect(within(dialog).getByRole('button', { name: 'Up/down: turbo' })).toBeInTheDocument()
    const mode = within(dialog).getByRole('radiogroup', { name: 'Mode' })
    expect(within(mode).queryAllByRole('radio', { checked: true })).toHaveLength(0)
  })

  it('names the widget under the title on the root page', () => {
    mount()
    const dialog = open()
    expect(dialog.querySelector('.hd2-drawer-subtitle')?.textContent).toBe('Climate')
    expect(dialog).toHaveAccessibleName('Living Room')
  })

  it('opens on the root without a page slide; only moving between pages slides', () => {
    mount()
    const dialog = open()
    const body = () => dialog.querySelector('.hd2-drawer-body')!
    expect(body()).not.toHaveAttribute('data-enter')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Up/down: Auto' }))
    expect(body()).toHaveAttribute('data-enter', 'forward')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect(body()).toHaveAttribute('data-enter', 'back')
  })

  it('reopens on the root page after closing from a list page', () => {
    mount()
    const dialog = open()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Up/down: Auto' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    act(() => { vi.advanceTimersByTime(1000) })
    const again = open()
    expect(within(again).queryByRole('button', { name: 'Back' })).toBeNull()
    expect(again.querySelector('.hd2-drawer-body')).not.toHaveAttribute('data-enter')
  })

  describe('height between pages', () => {
    // jsdom lays nothing out: the popup measures 200 px on the root page and 320 px on a list page.
    const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) {
        if (!this.classList.contains('hd2-drawer') || this.style.height) return parseFloat(this.style.height) || 0
        return this.querySelector('[data-page="list"]') ? 320 : 200
      } })
    })
    afterEach(() => { if (saved) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', saved) })
    const heightEnd = (popup: HTMLElement) => {
      const event = new Event('transitionend', { bubbles: true })
      Object.defineProperty(event, 'propertyName', { value: 'height' })
      act(() => { popup.dispatchEvent(event) })
    }

    it('glides from the old page\'s height to the new one, then lets go', () => {
      mount()
      const dialog = open()
      expect(dialog.style.height).toBe('')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Up/down: Auto' }))
      expect(dialog.style.height).toBe('320px')
      expect(dialog).toHaveAttribute('data-resizing')
      heightEnd(dialog)
      expect(dialog.style.height).toBe('')
      expect(dialog).not.toHaveAttribute('data-resizing')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
      expect(dialog.style.height).toBe('200px')
      heightEnd(dialog)
      expect(dialog.style.height).toBe('')
    })

    it('does not size the drawer when reduced motion is set', () => {
      const matchMedia = window.matchMedia
      window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} })) as never
      try {
        mount()
        const dialog = open()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Up/down: Auto' }))
        expect(dialog.style.height).toBe('')
      } finally { window.matchMedia = matchMedia }
    })
  })

  it('a track draws one thumb, placed on the current option, that moves when another is chosen', () => {
    mount()
    const mode = within(open()).getByRole('radiogroup', { name: 'Mode' })
    const thumb = () => mode.querySelector<HTMLElement>('.hd2-segmented-thumb')!
    expect(thumb().style.getPropertyValue('--hd2-thumb-index')).toBe('1')
    expect(thumb().style.getPropertyValue('--hd2-thumb-count')).toBe('5')
    fireEvent.click(within(mode).getByRole('radio', { name: 'Heat' }))
    expect(thumb().style.getPropertyValue('--hd2-thumb-index')).toBe('4')
  })

  it('names options with underscores in words', () => {
    mount({ value: { ...report, swing: 'up_down_auto', swingModes: ['off', 'up_down_auto', 'a', 'b', 'c', 'd'], swingHorizontal: 'left_right_auto' } })
    const dialog = open()
    expect(within(dialog).getByRole('button', { name: 'Up/down: Up down auto' })).toBeInTheDocument()
  })

  it('a track draws each option as its icon over its label, the lit one filled; an option without an icon is its label alone', () => {
    mount({ drawer: { sections: [{ label: 'Mode', rows: [choice('Mode', 'setMode', 'mode', 'modes', {
      where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'off'] }, icons: { cool: 'ac_unit', heat: 'local_fire_department' } })] }] } })
    const mode = within(open()).getByRole('radiogroup', { name: 'Mode' })
    const icon = (name: string) => within(mode).getByRole('radio', { name }).querySelector('.hd2-icon')
    expect(icon('Cool')).toHaveAttribute('data-weight', 'fill')
    expect(icon('Heat')).toHaveAttribute('data-weight', 'regular')
    expect(icon('Dry')).toBeNull()
    expect(within(mode).getByRole('radio', { name: 'Dry' })).toHaveAttribute('data-show', 'label')
    expect(screen.getByRole('dialog').querySelector('.hd2-drawer-led')).toBeNull()
  })

  it('an option icon the Owner picked replaces the fixed one, through the same setting a segmented control reads', () => {
    const glyph = (saved: Record<string, unknown>) => {
      mount({
        drawer: { sections: [{ label: 'Mode', rows: [choice('Mode', 'setMode', 'mode', 'modes', { icons: { cool: 'ac_unit', heat: 'mode_fan' }, iconSetting: 'modeIcons' })] }] },
        settings: { declared: { modeIcons: { kind: 'optionIcons', label: 'Mode icons', of: { choices: { from: { input: 'climate', field: 'modes' } } }, default: {} } }, saved },
        value: { ...report, mode: 'heat', modes: ['cool', 'heat'] },
      })
      const html = within(open()).getByRole('radio', { name: 'Cool' }).querySelector('.hd2-icon')?.innerHTML
      cleanup()
      return html
    }
    const fixed = glyph({})
    const fan = glyph({ modeIcons: { cool: 'mode_fan', heat: 'mode_fan' } })
    expect(fixed).toBeTruthy()
    expect(fan).not.toBe(fixed)
    expect(fan).toBe(glyph({ modeIcons: { cool: 'mode_fan' } }))
  })

  it('a toggle row draws its glyph (power by default), filled when on, with no LED', () => {
    const { intents } = mount({ drawer: { sections: [{ rows: [{ kind: 'toggle', label: 'Power', input: 'climate', action: 'setPower', value: { bind: 'climate.isOn' } }] }] } })
    const power = within(open()).getByRole('switch', { name: 'Power' })
    expect(power).toHaveAttribute('aria-checked', 'true')
    expect(power.querySelector('.hd2-icon')).toHaveAttribute('data-weight', 'fill')
    expect(power.querySelector('.hd2-drawer-led')).toBeNull()
    fireEvent.click(power)
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setPower', args: { isOn: false } }])
  })

  it('a drawer with a title expression uses it', () => {
    mount({ drawer: { ...climateDrawer, title: 'Bedroom unit' } })
    fireEvent.click(screen.getByRole('button', { name: 'More settings for Bedroom unit' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Bedroom unit')
  })
})

describe('More drawer list page', () => {
  const list = () => within(screen.getByRole('dialog')).getByRole('radiogroup', { name: 'Up/down' })
  const toList = () => { open(); fireEvent.click(screen.getByRole('button', { name: 'Up/down: Auto' })) }
  const eyebrow = () => screen.getByRole('dialog').querySelector('.hd2-drawer-eyebrow')?.textContent

  it('a select row opens its list, with a back keycap and the eyebrow', () => {
    mount()
    toList()
    expect(eyebrow()).toBe('Living Room · Swing')
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(within(list()).getAllByRole('radio').map(radio => radio.textContent)).toEqual(['Auto', 'Up', 'Middle', 'Down', 'Swing', 'Off'])
    expect(within(list()).getByRole('radio', { checked: true })).toHaveTextContent('Auto')
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Living Room')
  })

  it('choosing on the list sends at once and returns after 250 ms', () => {
    const { intents } = mount()
    toList()
    fireEvent.click(within(list()).getByRole('radio', { name: 'Middle' }))
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'climate', action: 'setSwing', args: { swing: 'middle' } }])
    expect(within(list()).getByRole('radio', { checked: true })).toHaveTextContent('Middle')
    act(() => { vi.advanceTimersByTime(250) })
    expect(screen.queryByRole('radiogroup', { name: 'Up/down' })).toBeNull()
    expect(screen.getByRole('button', { name: /Up\/down: / })).toBeInTheDocument()
  })

  it('the back button is bare, like Close', () => {
    mount()
    toList()
    expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute('data-plain')
  })

  it('options lead with their icon, filled when lit; without any icons the list has no icon slot', () => {
    // A one-row drawer opens straight on its list.
    mount({ drawer: { sections: [{ label: 'Swing', rows: [choice('Up/down', 'setSwing', 'swing', 'swingModes', { icons: { auto: 'swap_vertical_circle' } })] }] } })
    open()
    const slots = [...list().querySelectorAll('.hd2-drawer-option')].map(option => option.querySelector('.hd2-drawer-option-icon'))
    // Every row keeps the slot so labels line up; only Auto has a glyph in it, filled because it is current.
    expect(slots.every(Boolean)).toBe(true)
    expect(slots[0]?.querySelector('.hd2-icon')).toHaveAttribute('data-weight', 'fill')
    expect(slots[1]?.querySelector('.hd2-icon')).toBeNull()
    expect(list().querySelector('.hd2-drawer-led')).toBeNull()
    cleanup()
    mount()
    toList()
    expect(list().querySelector('.hd2-drawer-option-icon')).toBeNull()
  })

  it('Back returns without sending', () => {
    const { intents } = mount()
    toList()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Up/down: Auto' })).toBeInTheDocument()
    expect(intents).toEqual([])
  })

  it('a one-row drawer opens on its list and stays open after a choice', () => {
    const presets = { sections: [{ label: 'Preset', rows: [choice('Preset', 'setFanMode', 'fanMode', 'fanModes')] }] }
    const { intents } = mount({ drawer: presets, value: { ...report, fanMode: 'sleep', fanModes: ['normal', 'eco', 'sleep', 'nature', 'breeze', 'turbo'] } })
    open()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
    const presetList = within(dialog).getByRole('radiogroup', { name: 'Preset' })
    fireEvent.click(within(presetList).getByRole('radio', { name: 'Turbo' }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(intents).toHaveLength(1)
    expect(within(screen.getByRole('dialog')).getByRole('radiogroup', { name: 'Preset' })).toBeInTheDocument()
  })

  describe('scroll position', () => {
    const sizes = { clientHeight: 132, scrollHeight: 264 }
    const saved = Object.fromEntries(Object.keys(sizes).map(key => [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)]))
    beforeEach(() => { for (const [key, value] of Object.entries(sizes)) Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => value }) })
    afterEach(() => { for (const [key, descriptor] of Object.entries(saved)) if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor) })
    // The well stays a solid recess; only the scroller inside it fades, so the fade meets the well, not the drawer.
    const well = () => list().closest('.hd2-drawer-scroll') as HTMLElement
    it('the fade is on the scroller inside the well, not the well', () => {
      mount({ value: { ...report, swing: 'down' } })
      fireEvent.click(within(open()).getByRole('button', { name: 'Up/down: Down' }))
      expect(well().parentElement).toHaveClass('hd2-drawer-well')
      expect(well().parentElement).not.toHaveAttribute('data-fade-top')
    })

    it('the list opens scrolled to centre the current option', () => {
      mount({ value: { ...report, swing: 'down' } })
      fireEvent.click(within(open()).getByRole('button', { name: 'Up/down: Down' }))
      expect(well().scrollTop).toBe(88)
      expect(well()).toHaveAttribute('data-fade-top')
      expect(well()).toHaveAttribute('data-fade-bottom')
    })

    it('clamps to the end of the list', () => {
      mount({ value: { ...report, swing: 'off' } })
      fireEvent.click(within(open()).getByRole('button', { name: 'Up/down: Off' }))
      expect(well().scrollTop).toBe(132)
      expect(well()).not.toHaveAttribute('data-fade-bottom')
    })

    it('opens at the top and lights nothing when the current value is not offered', () => { // Review Focus 5
      mount({ value: { ...report, swing: 'turbo' } })
      fireEvent.click(within(open()).getByRole('button', { name: 'Up/down: turbo' }))
      expect(well().scrollTop).toBe(0)
      expect(within(list()).queryAllByRole('radio', { checked: true })).toHaveLength(0)
      expect(well()).toHaveAttribute('data-fade-bottom')
    })
  })

  it('returns to the root when the open row loses its options', () => { // Review Focus 1
    const { rerender } = mount()
    toList()
    rerender({ ...report, swingModes: [] })
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('radiogroup', { name: 'Up/down' })).toBeNull()
    expect(within(dialog).getByRole('radiogroup', { name: 'Mode' })).toBeInTheDocument()
  })

  it('disables the options while the device is unavailable', () => {
    const { rerender, intents } = mount()
    toList()
    rerender(report, undefined, 'stale')
    for (const radio of within(list()).getAllByRole('radio')) expect(radio).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(within(list()).getByRole('radio', { name: 'Up' }))
    expect(intents).toEqual([])
  })

  it('swaps pages without motion when reduced motion is set', () => {
    const matchMedia = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} })) as never
    try {
      mount()
      expect(open()).toHaveAttribute('data-motion', 'none')
    } finally { window.matchMedia = matchMedia }
  })
})

