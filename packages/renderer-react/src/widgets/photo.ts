// The photo a widget's photos setting shows, and the one behind a page (HAK-548). The host plays both; a widget reads
// their date, place and album, and draws its own with an artwork surface.

/** A photo as the host hands it to a widget. `takenAt` as its source gave it, in the time where it was taken. */
export type WidgetPhotoDetails = { takenAt?: string; place?: string; album?: string }
/** `src` is the host's own path to the picture, sized for the tile; `focus` the point of it to keep in view; `quick` when someone tapped for it. */
export type WidgetPhoto = WidgetPhotoDetails & { src: string; focus?: { x: number; y: number }; quick?: boolean }

/** What a widget reads of a photo: null where the source doesn't know. */
export function photoFields({ takenAt, place, album }: WidgetPhotoDetails, locale: string) {
  // The date is the one on the clock where it was taken, whatever zone the household is in.
  const day = takenAt ? Date.parse(takenAt.slice(0, 10) + 'T00:00:00Z') : NaN
  const date = Number.isNaN(day) ? null : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day)
  return { date, place: place ?? null, album: album ?? null }
}

const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice"><defs>
<linearGradient id="s" x2="0" y2="1"><stop stop-color="#34558b"/><stop offset=".55" stop-color="#e59a7b"/><stop offset="1" stop-color="#f7d9a6"/></linearGradient>
<linearGradient id="w" x2="0" y2="1"><stop stop-color="#c98a7c"/><stop offset="1" stop-color="#24395c"/></linearGradient></defs>
<path fill="url(#s)" d="M0 0h800v400H0z"/><circle cx="520" cy="300" r="42" fill="#fff1d2"/>
<path fill="#6c6a90" d="M0 340 150 230l90 70 130-120 120 130 90-60 220 130v40H0z"/><path fill="#3f4a73" d="M0 380l180-70 160 60 180-50 280 70v30H0z"/>
<path fill="url(#w)" d="M0 400h800v200H0z"/></svg>`

/** What a preview shows in place of the household's photos: a photo where the host has `demo.photo`, else this drawing. */
export const samplePhoto: WidgetPhoto = { src: 'data:image/svg+xml,' + encodeURIComponent(picture), takenAt: '2026-08-08T16:20:00', place: 'Fujiyoshida, Japan', album: 'Japan 2026' }
