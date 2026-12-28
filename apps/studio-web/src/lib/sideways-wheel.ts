import { useEffect, type RefObject } from "react"

/**
 * Lets a mouse wheel, which only scrolls up and down, scroll a row sideways. React's wheel handler is passive, so it
 * can't stop the page from scrolling too; a native listener can.
 */
export function useSidewaysWheel(row: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = row.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || element.scrollWidth <= element.clientWidth) return
      event.preventDefault()
      element.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY
    }
    element.addEventListener("wheel", onWheel, { passive: false })
    return () => element.removeEventListener("wheel", onWheel)
  }, [row])
}
