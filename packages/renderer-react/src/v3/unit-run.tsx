import { useLayoutEffect, useRef } from 'react'
import { observeResize } from './measure.ts'

/**
 * Doc 37: a number's unit, laid out as a run that may shrink to nothing (offered.css) while the digits keep their width.
 * A unit cut short is hidden whole, never shown in part: "21.5 kW" becomes "21.5", never "21.5 k". It keeps the box it
 * was given, so hiding it moves nothing, and shows again once its row has room.
 */
export function UnitRun({text}:{text:string}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const run = ref.current!
    const update = () => {
      // The words' own width against the run's: the run clips them, so its scroll width can't be trusted.
      const short = run.firstElementChild!.getBoundingClientRect().width - run.getBoundingClientRect().width > 0.5
      if (short !== run.hasAttribute('data-dropped')) run.toggleAttribute('data-dropped', short)
    }
    update()
    return observeResize(run, update)
  }, [text])
  return <span ref={ref} className="hv3-unit-run"><span>{text}</span></span>
}
