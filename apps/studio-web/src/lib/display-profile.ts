import type { Configuration, Display } from "@/api/client"

const label = { landscape: "Landscape", portrait: "Portrait" } as const

/** Facts about a display's configuration for its header and Status card. */
export function describeConfiguration(configuration: Configuration) {
  const orientation = configuration.defaultOrientation
  const profile = configuration.profiles[orientation]
  const enabled = (["landscape", "portrait"] as const).filter(o => configuration.profiles[o])
  const home = configuration.pages.find(page => page.id === configuration.homePageId)
  const pages = configuration.pages.length
  return {
    orientationLabel: enabled.length === 2 ? "Landscape + Portrait" : label[orientation],
    /** "800 × 480" */
    size: profile ? `${profile.widthCssPx} × ${profile.heightCssPx}` : null,
    /** "10 × 6" */
    grid: profile ? `${profile.cols} × ${profile.rows}` : null,
    /** "800 × 480 · landscape · 10 × 6" (mono) */
    profileLine: profile ? `${profile.widthCssPx} × ${profile.heightCssPx} · ${orientation} · ${profile.cols} × ${profile.rows}` : "No profile yet",
    pagesLine: pages === 0 ? "No pages yet" : `${pages} ${pages === 1 ? "page" : "pages"}${home ? ` · Home is ${home.name}` : ""}`,
  }
}

export function lastSeenLabel(timestamp: string | null) {
  if (!timestamp) return "Never"
  const date = new Date(timestamp)
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

/** Same window the server uses: a display that hasn't reported for two minutes is offline. */
export const onlineWindowMs = 2 * 60_000
export const isOnline = (display: Pick<Display, "lastSeenAt">) =>
  Boolean(display.lastSeenAt && Date.now() - Date.parse(display.lastSeenAt) < onlineWindowMs)
