import { createContext, useContext, useRef, type CSSProperties, type ReactNode } from 'react'
import { defaultDisplayStyle, styleVariables, type DisplayStyle } from './style.ts'

export const StyleContext = createContext<DisplayStyle>(defaultDisplayStyle)

/** The display style that widgets inside a StyledSurface render with. */
export function useDisplayStyle() {
  return useContext(StyleContext)
}

/** Applies a display's style to everything inside it: version 2 widgets read only these variables. */
export function StyledSurface({ style: given, children, className }: { style: DisplayStyle; children: ReactNode; className?: string }) {
  // Hosts build the style afresh each render. A new object would redraw every widget reading it, memoised or not (on a
  // kiosk, every tile on every page at the start of each swipe), so the earlier one is kept while it holds the same.
  const kept = useRef(given)
  if (kept.current !== given && JSON.stringify(kept.current) !== JSON.stringify(given)) kept.current = given
  const style = kept.current
  return <StyleContext.Provider value={style}>
    <div data-haku-display-theme="" data-theme={style.appearance} data-surface={style.surface} data-rendering={style.rendering}
      data-low-power={style.lowPower || undefined} className={className} style={styleVariables(style) as CSSProperties}>
      {children}
    </div>
  </StyleContext.Provider>
}
