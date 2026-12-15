// The segmented control (HAK-142): one option from a list, the current one lit, a tap sends it. Labels and icons come
// from the node or from the list setting's fixed choices.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { V2SettingDeclaration, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { WidgetV2, type DisplayWidget, type WidgetIntent } from '@haku/renderer-react'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function mount(root: Partial<Extract<V2WidgetNode, { type: 'segmented' }>>, value: Record<string, unknown>, options: {
  actions?: string[]; availability?: 'ready' | 'stale'; inert?: boolean; capability?: string; settings?: Record<string, V2SettingDeclaration>; saved?: DisplayWidget['settings']
} = {}) {
  const node = { type: 'segmented', input: 'x', action: 'setMode', value: { bind: 'x.mode' }, options: { bind: 'x.modes' }, limit: 5, ...root } as V2WidgetNode
  const manifest: V2WidgetPackage = { formatVersion: 2, key: 'test.segmented', release: '1.0.0', title: 'Fan', inputs: { x: { capability: options.capability ?? 'control.mode.v1' } },
    settings: options.settings ?? {}, layouts: [{ footprint: '4x1', root: node }] }
  const widget: DisplayWidget = { id: id(1), definitionId: id(2), settings: options.saved ?? {}, bindings: { x: id(3) } }
  const intents: WidgetIntent[] = []
  const draw = (report: Record<string, unknown>) => <WidgetV2 widget={widget} manifest={manifest} cols={4} rows={1} onIntent={options.inert ? undefined : intent => intents.push(intent)}
    state={{ instanceId: widget.id, availableActions: (options.actions ?? ['setMode']).map(action => ({ inputKey: 'x', action: action as 'setMode' })),
      inputs: { x: { availability: options.availability ?? 'ready', receivedAt: '2026-12-04T00:00:00.000Z', value: report as never } } }} />
  const view = render(draw(value))
  return { intents, report: (next: Record<string, unknown>) => view.rerender(draw(next)) }
}
const radios = () => screen.queryAllByRole('radio')
const checked = () => radios().filter(radio => radio.getAttribute('aria-checked') === 'true').map(radio => radio.getAttribute('aria-label') ?? radio.textContent)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('segmented', () => {
  it('draws the options in a radio group with their labels', () => {
    mount({ labels: { low: 'Quiet' } }, { mode: 'auto', modes: ['auto', 'low'] })
    expect(screen.getByRole('radiogroup')).toBeInTheDocument()
    expect(radios().map(radio => radio.textContent)).toEqual(['Auto', 'Quiet'])
  })

  it('keeps option text as given with case original', () => {
    mount({ case: 'original' }, { mode: 'fan_only', modes: ['auto', 'fan_only'] })
    expect(radios().map(radio => radio.textContent)).toEqual(['auto', 'fan_only'])
  })

  it('lights the current value', () => {
    mount({ labels: { low: 'Quiet' } }, { mode: 'low', modes: ['auto', 'low'] })
    expect(checked()).toEqual(['Quiet'])
  })

  it('sends one intent with the option as the argument', () => {
    const { intents } = mount({}, { mode: 'low', modes: ['auto', 'low'] })
    fireEvent.click(screen.getByRole('radio', { name: 'Auto' }))
    expect(intents).toEqual([{ instanceId: id(1), inputKey: 'x', action: 'setMode', args: { mode: 'auto' } }])
  })

  it('holds the latest tap until the device reports it', () => {
    const { report } = mount({}, { mode: 'low', modes: ['auto', 'low', 'high'] })
    fireEvent.click(screen.getByRole('radio', { name: 'Auto' }))
    fireEvent.click(screen.getByRole('radio', { name: 'High' }))
    expect(checked()).toEqual(['High'])
    // The first tap's report arrives late: the second tap stays lit.
    report({ mode: 'auto', modes: ['auto', 'low', 'high'] })
    expect(checked()).toEqual(['High'])
    report({ mode: 'high', modes: ['auto', 'low', 'high'] })
    expect(checked()).toEqual(['High'])
    act(() => { vi.advanceTimersByTime(11000) })
    expect(checked()).toEqual(['High'])
  })

  it('lights no segment for a value outside the options, and every segment can be pressed', () => {
    const { intents } = mount({}, { mode: 'turbo', modes: ['auto', 'low'] })
    expect(checked()).toEqual([])
    radios().forEach(radio => expect(radio).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(screen.getByRole('radio', { name: 'Low' }))
    expect(intents).toHaveLength(1)
  })

  it('is hidden when the unit does not take the action', () => {
    mount({}, { mode: 'auto', modes: ['auto', 'low'] }, { actions: [] })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('draws inert, lit and disabled, without a display to send to (a Studio preview)', () => {
    mount({}, { mode: 'low', modes: ['auto', 'low'] }, { inert: true })
    expect(checked()).toEqual(['Low'])
    radios().forEach(radio => expect(radio).toHaveAttribute('aria-disabled', 'true'))
  })

  it('applies where before the limit', () => {
    mount({ limit: 4, where: { op: 'compare', cmp: 'ne', args: [{ bind: 'item' }, 'b'] } }, { mode: 'a', modes: ['a', 'b', 'c', 'd', 'e', 'f'] })
    expect(radios().map(radio => radio.textContent)).toEqual(['A', 'C', 'D', 'E'])
  })

  it('selects with the keyboard: arrows move focus, Space sends', () => {
    const { intents } = mount({}, { mode: 'auto', modes: ['auto', 'low', 'high'] })
    const [auto, low] = radios()
    expect(auto).toHaveAttribute('tabindex', '0')
    expect(low).toHaveAttribute('tabindex', '-1')
    auto!.focus()
    fireEvent.keyDown(auto!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(low)
    expect(intents).toHaveLength(0)
    fireEvent.keyDown(low!, { key: ' ' })
    expect(intents.map(intent => intent.args)).toEqual([{ mode: 'low' }])
  })

  it.each([[1], [2], [3], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [5, 5]].map(rows => ({ rows })))
    ('fills rows of $rows in the balanced arrangement', ({ rows }) => {
      const modes = Array.from({ length: rows.reduce((sum, row) => sum + row, 0) }, (_, index) => `Mode ${index + 1}`)
      mount({ arrangement: 'balanced', limit: 10 }, { mode: modes[0], modes })
      const group = screen.getByRole('radiogroup')
      const rowSizes = rows.length === 1 ? [radios().length]
        : Array.from(group.children, row => row.querySelectorAll('[role="radio"]').length)
      expect(rowSizes).toEqual(rows)
      expect(radios().map(radio => radio.textContent)).toEqual(modes)
    })

  it('moves focus between uneven rows and sends a single choice', () => {
    const { intents } = mount({ arrangement: 'balanced', limit: 10 }, { mode: 'a', modes: ['a', 'b', 'c', 'd', 'e'] })
    const [a, , c, , e] = radios()
    c!.focus()
    fireEvent.keyDown(c!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(e)
    fireEvent.keyDown(e!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(c)
    fireEvent.keyDown(c!, { key: 'Home' })
    expect(document.activeElement).toBe(a)
    fireEvent.keyDown(a!, { key: 'End' })
    fireEvent.keyDown(e!, { key: 'Enter' })
    expect(intents.map(intent => intent.args)).toEqual([{ mode: 'e' }])
  })

  it('stacks two choices and keeps a tab stop when a focused option disappears', () => {
    const { report } = mount({ arrangement: 'stack', limit: 2 }, { mode: 'a', modes: ['a', 'b', 'c'] })
    const [a, b] = radios()
    expect(a!.parentElement).not.toBe(b!.parentElement)
    a!.focus()
    fireEvent.keyDown(a!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(b)
    report({ mode: 'a', modes: ['a'] })
    expect(radios()[0]).toHaveAttribute('tabindex', '0')
  })

  it('is disabled until the input is ready', () => {
    const { intents } = mount({}, { mode: 'auto', modes: ['auto', 'low'] }, { availability: 'stale' })
    radios().forEach(radio => expect(radio).toHaveAttribute('aria-disabled', 'true'))
    fireEvent.click(screen.getByRole('radio', { name: 'Low' }))
    expect(intents).toHaveLength(0)
  })

  it('draws icons with labels, or icons alone named by their label', () => {
    mount({ icons: { auto: 'mode_fan' }, show: 'both' }, { mode: 'auto', modes: ['auto', 'low'] })
    const auto = screen.getByRole('radio', { name: 'Auto' })
    expect(auto.querySelector('.hd2-icon')).not.toBeNull()
    expect(auto).toHaveTextContent('Auto')
  })

  it('icon-only segments name themselves by label and fall back to the label without an icon', () => {
    mount({ icons: { auto: 'mode_fan' }, show: 'icon' }, { mode: 'auto', modes: ['auto', 'low'] })
    const auto = screen.getByRole('radio', { name: 'Auto' })
    expect(auto.querySelector('.hd2-icon')).not.toBeNull()
    expect(auto).not.toHaveTextContent('Auto')
    expect(auto).toHaveAttribute('aria-checked', 'true')
    const low = screen.getByRole('radio', { name: 'Low' })
    expect(low.querySelector('.hd2-icon')).toBeNull()
    expect(low).toHaveTextContent('Low')
  })

  it.each([
    { description: 'the declared default', value: undefined, icon: true, label: true },
    { description: 'Label only', value: 'label', icon: false, label: true },
    { description: 'Icon only', value: 'icon', icon: true, label: false },
    { description: 'the static fallback for an invalid value', value: 'invalid', icon: true, label: true },
  ])('resolves $description and keeps unillustrated options identifiable', ({ value, icon, label }) => {
    const show: V2SettingDeclaration = { kind: 'choice', label: 'Show', default: 'both', choices: [
      { value: 'both', label: 'Both' }, { value: 'label', label: 'Label' }, { value: 'icon', label: 'Icon' },
    ] }
    const { intents } = mount({ show: 'both', showSetting: 'show' },
      { mode: 'auto', modes: ['auto', 'low'], icons: { auto: 'mode_fan' } }, { settings: { show }, saved: value === undefined ? undefined : { show: value } })
    const auto = screen.getByRole('radio', { name: 'Auto' })
    const low = screen.getByRole('radio', { name: 'Low' })
    expect(Boolean(auto.querySelector('.hd2-icon'))).toBe(icon)
    expect(Boolean(auto.querySelector('.hd2-segment-label'))).toBe(label)
    expect(low).toHaveTextContent('Low')
    expect(low.querySelector('.hd2-icon')).toBeNull()
    auto.focus()
    fireEvent.keyDown(auto, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(low)
    fireEvent.keyDown(low, { key: 'Enter' })
    expect(intents.map(intent => intent.args)).toEqual([{ mode: 'low' }])
  })

  it('takes labels and icons from the fixed choices of a list setting', () => {
    const modes: V2SettingDeclaration = { kind: 'list', label: 'Modes', max: 3, default: ['cool', 'heat'],
      of: { choices: [{ value: 'cool', label: 'Chill', icon: 'ac_unit' }, { value: 'heat', label: 'Warm', icon: 'local_fire_department' }] } }
    mount({ input: 'x', value: { bind: 'x.mode' }, options: { bind: 'setting.modes' }, show: 'icon' },
      { isOn: true, mode: 'cool', modes: ['cool', 'heat'] }, { capability: 'climate.control.v1', settings: { modes } })
    const cool = screen.getByRole('radio', { name: 'Chill' })
    expect(cool.querySelector('.hd2-icon')).not.toBeNull()
    expect(cool).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Warm' })).toBeInTheDocument()
  })

  describe('icons the Owner picks (HAK-151)', () => {
    const icons: V2SettingDeclaration = { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'x', field: 'modes' } } }, default: {} }
    const picked = (saved: Record<string, string>, root: Partial<Extract<V2WidgetNode, { type: 'segmented' }>> = {}) =>
      mount({ iconSetting: 'icons', icons: { auto: 'mode_fan' }, show: 'both', ...root }, { mode: 'auto', modes: ['auto', 'Quiet'] },
        { settings: { icons }, saved: { icons: saved } as never })
    const glyph = (name: string) => screen.getByRole('radio', { name }).querySelector('.hd2-icon')?.innerHTML

    it('draws the icon the Owner picked for an option with no built-in icon', () => {
      picked({ Quiet: 'bedtime' })
      expect(glyph('Quiet')).toBeTruthy()
      expect(screen.getByRole('radio', { name: 'Quiet' })).toHaveAttribute('data-show', 'both')
    })

    it('puts a picked icon ahead of the built-in one', () => {
      picked({})
      const builtIn = glyph('Auto')
      cleanup()
      picked({ auto: 'bedtime' })
      expect(glyph('Auto')).toBeTruthy()
      expect(glyph('Auto')).not.toEqual(builtIn)
    })

    it('falls back to the built-in icon, then the label, with nothing picked', () => {
      picked({})
      expect(glyph('Auto')).toBeTruthy()
      expect(screen.getByRole('radio', { name: 'Quiet' }).querySelector('.hd2-icon')).toBeNull()
      expect(screen.getByRole('radio', { name: 'Quiet' })).toHaveTextContent('Quiet')
    })

    it('ignores a saved name outside the Haku icon set', () => {
      picked({ Quiet: 'not-an-icon' })
      expect(screen.getByRole('radio', { name: 'Quiet' }).querySelector('.hd2-icon')).toBeNull()
    })
  })

  describe('icons and names the device reports (HAK-153)', () => {
    const glyph = (name: string) => screen.getByRole('radio', { name }).querySelector('.hd2-icon')?.innerHTML
    const reported = { mode: 'auto', modes: ['auto', 'eco', 'Quiet'], icons: { auto: 'mode_fan', eco: 'eco' }, labels: { auto: 'Auto', eco: 'Eco mode' } }

    it('draws the icon and name the report gives an option, keyed by the option', () => {
      mount({ show: 'both', case: 'original' }, reported)
      expect(radios().map(radio => radio.textContent)).toEqual(['Auto', 'Eco mode', 'Quiet'])
      expect(glyph('Eco mode')).toBeTruthy()
      expect(screen.getByRole('radio', { name: 'Quiet' }).querySelector('.hd2-icon')).toBeNull()
    })

    it('ranks the report after the Owner and ahead of the node', () => {
      const icons: V2SettingDeclaration = { kind: 'optionIcons', label: 'Icons', of: { choices: { from: { input: 'x', field: 'modes' } } }, default: {} }
      mount({ show: 'both', icons: { auto: 'ac_unit', Quiet: 'bedtime' }, labels: { auto: 'Node auto', Quiet: 'Hush' }, iconSetting: 'icons' }, reported, { settings: { icons } })
      const fromReport = glyph('Auto')
      expect(radios().map(radio => radio.textContent)).toEqual(['Auto', 'Eco mode', 'Hush'])
      expect(glyph('Hush')).toBeTruthy()
      cleanup()
      mount({ show: 'both', icons: { auto: 'ac_unit' } }, { mode: 'auto', modes: ['auto'] })
      const fromNode = glyph('Auto')
      expect(fromReport).not.toEqual(fromNode)
      cleanup()
      mount({ show: 'both', iconSetting: 'icons' }, reported, { settings: { icons }, saved: { icons: { auto: 'bedtime' } } as never })
      expect(glyph('Auto')).not.toEqual(fromReport)
    })

    it('ignores report icons outside the Haku icon set and names of the wrong shape', () => {
      mount({ show: 'both' }, { mode: 'auto', modes: ['auto', 'eco'], icons: { auto: 'mdi:fan-auto' }, labels: ['Auto'] })
      expect(screen.getByRole('radio', { name: 'Auto' }).querySelector('.hd2-icon')).toBeNull()
      expect(radios().map(radio => radio.textContent)).toEqual(['Auto', 'Eco'])
    })
  })
})

