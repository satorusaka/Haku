import type { ReactNode } from 'react'

const icon = (drawing: ReactNode) => ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>{drawing}</svg>
)

export const ArrowOut = icon(<path d="M7 17 17 7M8 7h9v9" />)
export const ArrowRight = icon(<path d="M5 12h14m-6-6 6 6-6 6" />)
export const Calendar = icon(<path d="M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />)
export const Check = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />)
export const Cloud = icon(<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 0 1 0 9Z" />)
export const Copy = icon(<path d="M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2" />)
export const Feed = icon(<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16M5 19h.01" />)
export const Search = icon(<path d="m21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />)
