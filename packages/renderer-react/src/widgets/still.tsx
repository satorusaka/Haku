// Widgets that stand still: what never moves on its own while a page is only a small preview (HAK-700).
import { createContext, useContext, type ReactNode } from 'react'

const StillContext = createContext(false)
/** Whether what is here stands still. */
export const useStill = () => useContext(StillContext)

const HeldTitlesContext = createContext(false)
/** Whether long titles here hold their start: in a still preview, and in the rows of a scrolling list (HAK-347). */
export const useTitlesHeld = () => useContext(HeldTitlesContext) || useStill()
/** The rows of a scrolling list. Only their long titles hold still; numbers still flip and busy icons still turn. */
export function HeldTitles({ children }: { children: ReactNode }) {
  return <HeldTitlesContext.Provider value>{children}</HeldTitlesContext.Provider>
}

const ScrollingHeldContext = createContext(false)
/** Whether long titles and scrolling lists here wait at their start. */
export const useScrollingHeld = () => useContext(ScrollingHeldContext)
/**
 * Keeps long titles and scrolling lists at their start while `held`, for a page that isn't shown (HAK-721). They look
 * as they do in the pause before they move, and letting go starts that pause. Parts that turn wait as well: anything that
 * moves gets a layer of its own in the browser, and a page beside the current one should be one layer, so it slides in
 * whole (HAK-846). Everything else carries on.
 */
export function HoldScrolling({ held, children }: { held: boolean; children: ReactNode }) {
  return <ScrollingHeldContext.Provider value={held}>{children}</ScrollingHeldContext.Provider>
}

/**
 * Widgets that stand still while `still`: long titles and scrolling lists hold their start, nothing turns, and a
 * changed number shows at once. For previews where many pages show at once, since a browser redraws every tile that
 * moves. Turning it on or off redraws only the parts that move, not the tiles.
 */
export function StillWidgets({ still, children }: { still: boolean; children: ReactNode }) {
  return <StillContext.Provider value={still}>{children}</StillContext.Provider>
}

/** A part that turns for as long as it shows, and stands where it starts in a still preview or on a page beside the one shown. */
export function Turning({ className, children, ...rest }: { className: string; children: ReactNode; 'data-indeterminate'?: boolean }) {
  return <span className={className} data-still={useStill() || undefined} data-waiting={useScrollingHeld() || undefined} {...rest}>{children}</span>
}
