import { displayZooms, fullPageRoom, generateGrid, type GridProfile } from '@haku/contracts'

/**
 * The profile a Full Page or cover draws with: its page's, on the screen as it is now (HAK-758). Calibration lays out
 * grids; one widget that fills the page lays itself out for any size. The page keeps its zoom, except that a zoom over
 * 100% steps down on a smaller screen until the widget has the room it is made for, or the room it was published with.
 */
export function screenProfile(profile: GridProfile, screen: { width: number; height: number }): GridProfile {
  if (screen.width === profile.widthCssPx && screen.height === profile.heightCssPx) return profile
  const published = profile.zoom ?? 100
  const long = Math.min(fullPageRoom.long, Math.max(profile.widthCssPx, profile.heightCssPx) * 100 / published)
  const short = Math.min(fullPageRoom.short, Math.min(profile.widthCssPx, profile.heightCssPx) * 100 / published)
  const zoom = displayZooms.filter(step => step <= published && (step <= 100
    || (Math.max(screen.width, screen.height) * 100 / step >= long && Math.min(screen.width, screen.height) * 100 / step >= short))).at(-1) ?? published
  const size = { widthCssPx: screen.width, heightCssPx: screen.height }
  return generateGrid(size, zoom) ?? { ...profile, ...size, zoom }
}
