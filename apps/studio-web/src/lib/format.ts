/** "Just now", "4 min ago", "3 h ago", "2 days ago", or a date. Values never wrap, so keep them short. */
export function relativeTime(iso: string | null, now = new Date()) {
  if (!iso) return "Never"
  const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return "Just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`
  return shortDate(iso)
}

/** "12 Nov 2026". */
export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso))
}

/** "14:32" in the viewer's locale. */
export function clockTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso))
}
