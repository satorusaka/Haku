import { type WidgetNode, type WidgetPredicate, artwork, backgroundPhoto, clock, icon, level, photo, photosSetting, setting, stack, text, textSetting, toggleSetting, when, widget } from 'haku-sdk/widgets'
import { pageInset, pageLayouts } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'

// Photos (HAK-548): the Owner's photos from a connection such as Immich, played as a Photos background is. A tile is only
// the photo, with the widget's name, or the photo's place and date, along the bottom if the Owner wants them. Full Page is the Photo frame: the place and
// date, and the time beside them, over the widget's own photos or, with none chosen, the photo the page's background shows.
// Tapping one of the widget's own photos shows the next (HAK-566). Showing the name is HAK-727.

const settings = {
  label: textSetting('Name', 'Photos'),
  photos: photosSetting(),
  // Called what Studio calls the Name. A page has no such field, so the Photo frame has no such toggle.
  showLabel: toggleSetting('Widget label', false),
  caption: toggleSetting('Date and place', false),
  // The Photo frame captions unless the Owner turns it off. Studio shows each size the setting it reads.
  frameCaption: toggleSetting('Date and place', true),
}
type Photo = typeof photo | typeof backgroundPhoto
const chosen = (present: boolean): WidgetPredicate => ({ field: setting(settings, 'photos'), present })
const known = (of: Photo): WidgetPredicate => ({ any: [{ field: of('place'), present: true }, { field: of('date'), present: true }] })

/** The place over the date; the date alone where the photo doesn't know its place. */
const words = (of: Photo, place: number, date: number, weight: 420 | 600): WidgetNode => stack({ axis: 'vertical', gap: Math.round(place / 8) },
  when(text(of('place'), 'body', { size: place, weight, lines: 1, leading: 'tight' }), { field: of('place'), present: true }),
  when(level(text(of('date'), 'caption', { size: date, weight: 450, lines: 1, leading: 'tight' }), 'secondary'), { field: of('date'), present: true }))
const centred = (...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 8, fill: true }, ...children)
const picture = (size: number) => icon('photo_library', undefined, size)

const labelled = (equals: boolean) => ({ field: setting(settings, 'showLabel'), equals })
const captioned = { field: setting(settings, 'caption'), equals: true }
const small = (field: 'place' | 'date') => text(photo(field), 'caption', { size: 13, weight: 450, lines: 1, leading: 'tight' })
/** The widget's name as the heading, with the photo's place and date under it. */
const named = stack({ axis: 'vertical', gap: 2 },
  text(setting(settings, 'label'), 'body', { size: 15, weight: 600, lines: 1, leading: 'tight' }),
  when(level(small('place'), 'primary'), captioned, { field: photo('place'), present: true }),
  when(level(small('date'), 'secondary'), captioned, { field: photo('date'), present: true }))
// Shaded while there are words: the name, or a caption the photo has something for.
const shaded: WidgetPredicate[] = [{ any: [labelled(true), captioned] }, { any: [labelled(true), { field: photo('place'), present: true }, { field: photo('date'), present: true }] }]
const tile = artwork(stack({ axis: 'vertical', align: 'stretch', justify: 'end', fill: true },
  when(centred(picture(28), text('Choose photos', 'caption')), chosen(false)),
  // Chosen, but nothing to show yet, or nothing left in the album.
  when(centred(level(picture(28), 'tertiary')), chosen(true), { field: photo('image'), present: false }),
  when(named, labelled(true), { field: photo('image'), present: true }),
  when(words(photo, 15, 13, 600), labelled(false), captioned, known(photo))),
{ image: photo('image'), fill: 'image', scrim: shaded, tap: 'next' })

const frame = (k: number, portrait: boolean) => {
  const [place, date, time] = portrait ? [22, 15, 64] : [26, 16, 72]
  const caption = (of: Photo, ...conditions: WidgetPredicate[]) =>
    when(words(of, Math.round(place * k), Math.round(date * k), 420), { field: setting(settings, 'frameCaption'), equals: true }, known(of), ...conditions)
  return {
    padding: pageInset(k, 28, 28),
    ...artwork(stack({ axis: 'vertical', align: 'stretch', justify: 'end', fill: true },
      stack({ axis: 'horizontal', justify: 'between', gap: Math.round(20 * k) }, ...complicationLines(2, Math.round(17 * k), true)),
      stack({ axis: 'vertical', align: 'stretch', justify: 'end', fill: true }, stack({ axis: 'horizontal', align: 'end', justify: 'between', gap: Math.round(20 * k) },
        stack({ axis: 'vertical' },
          caption(photo, chosen(true)), caption(backgroundPhoto, chosen(false)),
          when(level(text('Choose photos', 'body', { size: Math.round(date * k) }), 'secondary'), chosen(false), { field: backgroundPhoto(), present: false })),
        text(clock.shortTime, 'title', { size: Math.round(time * k), weight: 300, numerals: 'proportional', trim: 'cap', lines: 1 })))),
    { image: photo('image'), fill: 'image', scrim: [{ any: [{ field: photo('image'), present: true }, { field: backgroundPhoto(), present: true }] }], tap: 'next' }),
  }
}

export default widget('haku.photos', '1.0.0', 'Photos', [], {
  '2x2..8x6': tile,
  ...pageLayouts(k => frame(k, false), k => frame(k, true)),
}, settings, undefined, undefined, places(2))
