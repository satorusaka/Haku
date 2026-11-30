import type { CSSProperties, ReactNode } from 'react'
import { styleVariables, type DisplayStyle } from './style.ts'

/** Applies a display's style to everything inside it: version 2 widgets read only these variables. */
export function StyledSurface({ style, children, className }: { style: DisplayStyle; children: ReactNode; className?: string }) {
  return <div data-haku-display-theme="" data-theme={style.appearance} data-surface={style.surface} data-rendering={style.rendering}
    data-low-power={style.lowPower || undefined} className={className} style={styleVariables(style) as CSSProperties}>
    {children}
  </div>
}
