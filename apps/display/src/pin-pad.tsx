import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { V1RuntimeSettings } from '@haku/contracts'
import { LockPasswordIcon } from '@hugeicons/core-free-icons'
import { pinMatches } from './pin.ts'
import { pinLayout } from './pin-layout.ts'
import { ShellIcon, type ShellGlyph } from './ui/icons.tsx'
import { cn } from './ui/utils.ts'

/** Hugeicons' free set has no backspace, so this one is drawn at its 1.5 stroke. */
const backspaceIcon: ShellGlyph = [
  ['path', { key: 'key', d: 'M9 5.5h9.5a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-1.9-.87L2.9 12.65a1 1 0 0 1 0-1.3L7.1 6.37A2.5 2.5 0 0 1 9 5.5Z', stroke: 'currentColor', strokeWidth: '1.5', strokeLinejoin: 'round' }],
  ['path', { key: 'cross', d: 'm12 9.75 4.5 4.5m0-4.5-4.5 4.5', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' }],
]

type Verifier = NonNullable<V1RuntimeSettings['pin']>

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', null, '0', 'delete'] as const

/**
 * The household's settings PIN (ADR-029), over the whole Settings page. It is drawn at the display zoom, or smaller
 * where that wouldn't fit above the toolbar, with the keypad beside the title on short screens. The last digit checks
 * the PIN, so there is no OK key. `active` is off while Settings is only a neighbour of the page on screen.
 */
export function PinPad({ verifier, bounds, zoom, active, onUnlock }: {
  verifier: Verifier; bounds: { width: number; height: number }; zoom: number; active: boolean; onUnlock: () => void
}) {
  const [digits, setDigits] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'wrong'>('idle')
  const entered = useRef('')
  const checking = useRef(false)
  const press = useCallback(async (key: string) => {
    if (checking.current) return
    const next = key === 'delete' ? entered.current.slice(0, -1) : entered.current + key
    entered.current = next
    setDigits(next)
    setState('idle')
    if (next.length < verifier.length) return
    checking.current = true
    setState('checking')
    const matches = await pinMatches(next, verifier).catch(() => false)
    checking.current = false
    if (matches) { onUnlock(); return }
    entered.current = ''
    setDigits('')
    setState('wrong')
  }, [verifier, onUnlock])
  useEffect(() => {
    if (!active) return
    const type = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (/^\d$/.test(event.key)) void press(event.key)
      else if (event.key === 'Backspace') void press('delete')
    }
    window.addEventListener('keydown', type)
    return () => window.removeEventListener('keydown', type)
  }, [active, press])

  const { beside, scale } = pinLayout(bounds, zoom)
  const wrong = state === 'wrong'
  return <div className="react-display-pin">
    <div className={cn('flex items-center text-center', beside ? 'gap-16' : 'flex-col gap-7')} style={{ zoom: scale } as CSSProperties}>
      <div className={cn('grid justify-items-center', beside ? 'w-52' : 'w-60')}>
        <ShellIcon icon={LockPasswordIcon} size={28} className="text-muted-foreground" />
        <h2 className="m-0 mt-2.5 text-2xl leading-8 font-normal">Enter PIN</h2>
        <p key={wrong ? 'wrong' : 'entry'} className={cn('m-0 mt-4 flex gap-4', wrong && 'react-display-pin-wrong')} aria-hidden>
          {Array.from({ length: verifier.length }, (_, index) => <span key={index} className={cn('size-3 rounded-full border-[1.5px]',
            wrong ? 'border-destructive bg-destructive' : index < digits.length ? 'border-primary bg-primary' : 'border-muted-foreground')} />)}
        </p>
        <p role="status" className="sr-only">{wrong ? '' : `${digits.length} of ${verifier.length} digits entered`}</p>
        <p role="alert" className="m-0 mt-2 h-5 text-sm leading-5 text-destructive-foreground">{wrong ? 'Wrong PIN' : ''}</p>
      </div>
      <div className="grid grid-cols-3 gap-x-5 gap-y-3" role="group" aria-label="Keypad">
        {keys.map(key => key === null ? <span key="blank" /> : <button key={key} type="button" data-slot="pin-key"
          aria-label={key === 'delete' ? 'Delete' : key} disabled={key === 'delete' && !digits} onClick={() => void press(key)}
          className={cn('grid size-18 cursor-pointer place-items-center rounded-full text-[28px] leading-none tabular-nums outline-none transition-[background-color,scale,opacity] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-95 motion-reduce:active:scale-100',
            key === 'delete' ? 'text-muted-foreground active:bg-accent disabled:opacity-0' : 'border border-border bg-background active:bg-secondary dark:bg-(--settings-card) dark:active:bg-input')}>
          {key === 'delete' ? <ShellIcon icon={backspaceIcon} size={28} /> : key}
        </button>)}
      </div>
    </div>
  </div>
}
