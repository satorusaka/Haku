// The site's own controls: a row of choices with a bar that slides to the chosen one, and two tiles for how widgets look.
import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Toggle } from '@base-ui/react/toggle'
import { Tick02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import type { Look } from './haku'
import { swatches } from './swatches'

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: [value: T, name: string, icon?: IconSvgElement][]
  onChange: (value: T) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null)
  useBeforePaint(() => {
    const node = row.current!
    const measure = () => {
      const chosen = node.querySelector<HTMLElement>('[data-checked]')
      if (chosen) setBar(now => (now?.left === chosen.offsetLeft && now.width === chosen.offsetWidth ? now : { left: chosen.offsetLeft, width: chosen.offsetWidth }))
    }
    measure()
    // The names change width once their font is in.
    const size = new ResizeObserver(measure)
    for (const item of node.children) size.observe(item)
    return () => size.disconnect()
  }, [value, options.length])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    const node = row.current!,
      chosen = node.querySelector<HTMLElement>('[data-checked]')
    if (!chosen) return
    // Only to a place the row can be: Safari on iPhone scrolls past an end and jumps back.
    const middle = chosen.offsetLeft - (node.clientWidth - chosen.offsetWidth) / 2
    node.scrollTo({ left: Math.max(0, Math.min(middle, node.scrollWidth - node.clientWidth)), behavior: 'smooth' })
  }, [value])
  return (
    <RadioGroup
      ref={row}
      aria-label={label}
      className="choice-row"
      data-icons={options.some(([, , icon]) => icon) || undefined}
      value={value}
      onValueChange={next => next !== value && onChange(next as T)}
    >
      {options.map(([id, name, icon]) => (
        <Radio.Root key={id} value={id} nativeButton render={<button type="button" />} className="choice">
          {icon && <HugeiconsIcon icon={icon} size={22} strokeWidth={1.6} aria-hidden />}
          {name}
        </Radio.Root>
      ))}
      <span className="choice-bar" aria-hidden style={bar ? { width: bar.width, transform: `translateX(${bar.left}px)` } : { opacity: 0 }} />
    </RadioGroup>
  )
}

type TileLook = Partial<Look> & Pick<Look, 'keyColor'>
/** What makes an element one of Haku's tiles, in the given look. */
const tile = ({ theme = 'dark', surface = 'solid', tinted = false, keyColor }: TileLook) => ({
  'data-theme': theme,
  'data-surface': surface,
  'data-tinted': tinted,
  style: { '--hw-color': keyColor } as CSSProperties,
})

/** The key colours, as one tile of lit cells. */
export function Swatches({ look, onChange }: { look: TileLook; onChange: (hex: string) => void }) {
  return (
    <RadioGroup {...tile(look)} className="hw look-tile look-colours" aria-label="Colour" value={look.keyColor} onValueChange={hex => onChange(hex as string)}>
      {swatches.map(({ name, hex }) => (
        <Radio.Root key={hex} value={hex} nativeButton aria-label={name} render={<button type="button" title={name} style={{ '--c': hex } as CSSProperties} />}>
          <HugeiconsIcon icon={Tick02Icon} size={20} strokeWidth={2.2} aria-hidden />
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}

/** Everything that changes how the widgets look, as two of Haku's own tiles: they wear the look they set. */
export function LookBar({ look, setLook }: { look: Look; setLook: (look: Look) => void }) {
  return (
    <div className="lookbar" role="group" aria-label="Look">
      <Swatches look={look} onChange={keyColor => setLook({ ...look, keyColor })} />
      <div {...tile(look)} className="hw look-tile look-modes">
        <Toggle pressed={look.theme === 'light'} onPressedChange={on => setLook({ ...look, theme: on ? 'light' : 'dark' })}>
          Light
        </Toggle>
        <Toggle pressed={look.surface === 'glass'} onPressedChange={on => setLook({ ...look, surface: on ? 'glass' : 'solid' })}>
          Glass
        </Toggle>
        <Toggle pressed={look.tinted} onPressedChange={tinted => setLook({ ...look, tinted })}>
          Tinted
        </Toggle>
      </div>
    </div>
  )
}
