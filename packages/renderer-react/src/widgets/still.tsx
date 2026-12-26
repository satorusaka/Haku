// Widgets that stand still: what never moves on its own while a page is only a small preview (HAK-700).
import { createContext, useContext, type ReactNode } from 'react'

const StillContext = createContext(false)
/** Whether what is here stands still. */
export const useStill = () => useContext(StillContext)

/**
 * Widgets that stand still while `still`: long titles and scrolling lists hold their start, and nothing turns. For
 * previews where many pages show at once, since a browser redraws every tile that moves. Turning it on or off redraws
 * only the parts that move, not the tiles. A scrolling list also keeps the long titles in its rows still (HAK-347).
 */
export function StillWidgets({ still, children }: { still: boolean; children: ReactNode }) {
  return <StillContext.Provider value={still}>{children}</StillContext.Provider>
}

/** A part that turns for as long as it shows, and stands where it starts in a still preview. */
export function Turning({ className, children, ...rest }: { className: string; children: ReactNode; 'data-indeterminate'?: boolean }) {
  return <span className={className} data-still={useStill() || undefined} {...rest}>{children}</span>
}
