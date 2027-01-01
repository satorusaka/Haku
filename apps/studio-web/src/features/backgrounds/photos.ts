import { chosenPhotoKind } from "@haku/contracts"
import type { LabelledPick, PhotoPageView, PhotoPick, PhotoPreview, PhotoSelection, V1Background } from "@haku/contracts"

// Photos backgrounds in Studio (HAK-545, HAK-547): a source, the collections or chosen photos it shows and how they play. Pure helpers.

export type PhotosBackground = Extract<V1Background, { type: "photos" }>
export type Collection = PhotoPageView["collections"][number]
export type Photo = PhotoPageView["photos"][number]
export type Show = PhotosBackground["source"]["show"]

/** A background of these collections or photos. It keeps how the last one played. */
export function photosOf(integrationId: string, show: Show, picks: LabelledPick[], previous: PhotosBackground | null): PhotosBackground {
  return {
    ...previous ?? { type: "photos", order: "shuffle", interval: 300, orientation: "match", dim: 0, blur: 0 },
    source: { integrationId, show, picks },
  }
}

export const samePick = (a: PhotoPick, b: PhotoPick) => a.kind === b.kind && a.id === b.id
export const pickOf = ({ kind, id, label }: Pick<Collection, "kind" | "id" | "label">): LabelledPick => ({ kind, ...(id === undefined ? {} : { id }), label })

export const chosenPick = (id: string): LabelledPick => ({ kind: chosenPhotoKind, id })

/** Photos in the order they came, under the day they were taken: "Thu 9 April", with the year when it isn't this one. */
export function photoDays(photos: Photo[], thisYear: number) {
  const days: { label: string | null; photos: Photo[] }[] = []
  for (const photo of photos) {
    // The date on the photo's own clock, so an offset must not move it to another day.
    const date = photo.takenAt ? new Date(`${photo.takenAt.slice(0, 10)}T00:00:00Z`) : null
    const label = date && new Intl.DateTimeFormat("en-GB", {
      weekday: "short", day: "numeric", month: "long", timeZone: "UTC", ...(date.getUTCFullYear() === thisYear ? {} : { year: "numeric" }),
    }).format(date).replace(",", "")
    const last = days.at(-1)
    if (last?.label === label) last!.photos.push(photo)
    else days.push({ label, photos: [photo] })
  }
  return days
}

/** The collections whose name has `search` in it, under the source's own headings. */
export function groupCollections(collections: Collection[], search: string) {
  const wanted = search.trim().toLowerCase()
  const groups = new Map<string, Collection[]>()
  for (const item of collections) {
    if (!item.label.toLowerCase().includes(wanted)) continue
    const group = item.group ?? "Collections"
    groups.set(group, [...groups.get(group) ?? [], item])
  }
  return [...groups].map(([group, items]) => ({ group, items }))
}

export const photoCount = (count: number) => `${count.toLocaleString("en")} ${count === 1 ? "photo" : "photos"}`

/** "259 photos", or "2 collections" when the source doesn't count one of them. */
export function picksSummary(picks: PhotoPick[], collections: Collection[]) {
  if (!picks.length) return ""
  const counts = picks.map(pick => collections.find(item => samePick(item, pick))?.count)
  if (counts.every(count => count !== undefined)) return photoCount(counts.reduce((sum, count) => sum + count, 0))
  return picks.length === 1 ? "1 collection" : `${picks.length} collections`
}

/** A preview photo as a background has it: the server's blurred copy under a filter, else the photo, which Studio blurs with CSS. */
export const previewPhotoUrl = (image: string, { filter, blur }: Pick<PhotosBackground, "filter" | "blur">) =>
  filter && blur > 0 ? `${image}?blur=${blur}` : image

/** The photo to show on a screen while the background is being chosen. */
export function choosePhoto(photos: PhotoPreview["photos"], screen: { width: number; height: number }, orientation: PhotoSelection["orientation"]) {
  const wide = screen.width >= screen.height
  return (orientation === "match" ? photos.find(photo => photo.width >= photo.height === wide) : undefined) ?? photos[0]
}

/** "“Venice” was deleted", or null while the source still has everything. */
export function missingLabels(picks: LabelledPick[], missing: PhotoPick[]) {
  const lost = picks.filter(pick => missing.some(gone => samePick(gone, pick)))
  if (!lost.length) return null
  if (lost[0]!.kind === chosenPhotoKind) return `${photoCount(lost.length)} ${lost.length === 1 ? "was" : "were"} deleted`
  const names = lost.map(pick => `“${pick.label}”`)
  return `${new Intl.ListFormat("en-GB").format(names)} ${names.length === 1 ? "was" : "were"} deleted`
}

const units = [[86_400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]] as const
function intervalLabel(seconds: number) {
  const [size, unit] = units.find(([size]) => seconds % size === 0)!
  return `${seconds / size} ${unit}${seconds === size ? "" : "s"}`
}
/** How often photos can change, with the one that is set even when it came from elsewhere. */
export const intervalItems = (current: number) => [...new Set([30, 60, 300, 900, 3600, 86_400, current])].sort((a, b) => a - b)
  .map(value => ({ value, label: intervalLabel(value) }))

export const orderItems = [
  { value: "shuffle", label: "Shuffle" }, { value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" },
] as const satisfies readonly { value: PhotoSelection["order"]; label: string }[]
