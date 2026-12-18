import type { V1ScreenClient, V1ScreenReport } from "@haku/contracts"

/** "1280 × 800 · Landscape" from the viewport a screen reported. */
export function screenSize(screen: V1ScreenReport) {
  const orientation = screen.widthCssPx >= screen.heightCssPx ? "Landscape" : "Portrait"
  return `${screen.widthCssPx} × ${screen.heightCssPx} · ${orientation}`
}

/** "1280 × 800 landscape", for running text. */
export const screenShort = (screen: V1ScreenReport) =>
  `${screen.widthCssPx} × ${screen.heightCssPx} ${screen.widthCssPx >= screen.heightCssPx ? "landscape" : "portrait"}`

/** "Chromium 131 on Linux". */
export const clientLabel = (client: V1ScreenClient) => `${client.browser} on ${client.os}`

/** "just now", "4 min ago", "3 h ago", "2 days ago": how long since a time, for short status text. */
export function ago(at: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? "yesterday" : `${days} days ago`
}

/** "12 minutes", "4 hours", "2 days": how long since a time, for "Offline for …". */
export function duration(since: string, now = Date.now()) {
  const minutes = Math.max(1, Math.floor((now - Date.parse(since)) / 60_000))
  const [value, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 48 * 60 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"]
  return `${value} ${unit}${value === 1 ? "" : "s"}`
}
