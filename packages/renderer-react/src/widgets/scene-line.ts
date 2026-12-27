import { createContext } from 'react'
/** Which line of a text an `over` with `each: 'line'` draws over, for its scenes' `$scene.line` and `$scene.lines`. */
export const SceneLineContext = createContext<{ line: number; lines: number } | undefined>(undefined)
