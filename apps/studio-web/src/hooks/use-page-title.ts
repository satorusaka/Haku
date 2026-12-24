import { useEffect } from "react"

const app = "Haku Studio"

/** Names the browser tab, most specific first: `usePageTitle("Kitchen", "Displays")` reads "Kitchen · Displays · Haku Studio". */
export function usePageTitle(...parts: (string | undefined)[]) {
  const title = [...parts.filter(Boolean), app].join(" · ")
  useEffect(() => { document.title = title }, [title])
}
