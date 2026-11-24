import { useSyncExternalStore } from "react"

/** True while the media query matches. Server and first render assume false. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    onChange => {
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    () => window.matchMedia(query).matches,
    () => false
  )
}

/** Studio breakpoints: phone below 768, tablet from 768, desktop from 1024. */
export const useIsTablet = () => useMediaQuery("(min-width: 768px)")
