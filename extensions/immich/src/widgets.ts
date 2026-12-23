import {
  add, capsule, frame, icon, input, layoutPriority, level, mapClamp, modify, padding, preview, rect, scaleToFill, scene, sceneSize, sceneText, setting, stack, sub, text,
  toggleSetting, value, when, widget,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { library as capability } from './capability.ts'

type Icon = Parameters<typeof icon>[0]
const palette = {
  rail: { light: '#dbdbd8', dark: '#313236' }, past: { light: '#d2d2cf', dark: '#4a4d54' },
  label: { light: '#8a8b90', dark: '#85868c' }, current: { light: '#1c1d20', dark: '#f4f4f5' },
}
const settings = { owner: toggleSetting('Account name', true) }
const library = input('library', capability.name)
const field = (key: string) => library.field(key)

const present = (key: string, not = false): WidgetPredicate => ({ field: field(key), present: !not })
const column = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap, fill: true }, ...children)
const baseline = (...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, ...children)
const between = (...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8 }, ...children)
const words = (content: Parameters<typeof text>[0], size: number, tone: 'secondary' | 'tertiary') => level(text(content, 'body', { size, lines: 1 }), tone)
const number = (key: string, size = 12, weight: 'light' | 'medium' = 'medium') => value(field(key), { digits: 0, fallback: '—', typography: { size, weight } })

/** The title with the account's name after it, which shortens first. */
const heading = (glyph: Icon, title: string, end?: WidgetNode, named = true) => between(
  stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 6 },
    level(icon(glyph, undefined, 16), 'secondary'),
    level(modify(text(title, 'body', { size: 13, weight: 'medium', lines: 1 }), layoutPriority(1)), 'secondary'),
    ...(named ? [when(words(field('owner'), 12, 'tertiary'), { field: setting(settings, 'owner'), equals: true }, present('owner'))] : [])),
  ...(end ? [end] : []))
const thisMonth = baseline(number('month'), words('this month', 12, 'tertiary'))

const count = (key: string, label: string) => stack({ axis: 'vertical', align: 'start', gap: 0 }, number(key, 24, 'light'), words(label, 12, 'secondary'))
const row = () => modify(stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
  count('photos', 'Photos'), count('videos', 'Videos'), count('albums', 'Albums'), count('people', 'People')), frame({ width: 'fill' }))
/** The counts that fit the narrowest tile at full size. With a longer one, the whole row is set smaller. */
const short = [['photos', 1e5], ['videos', 1e4], ['albums', 1e3], ['people', 1e3]].map(([key, below]) => ({ field: field(key as string), below: below as number }))
const counts = modify(stack({ axis: 'horizontal', align: 'center', fill: true },
  when(row(), ...short), when(modify(row(), scaleToFill({ min: 0.6, max: 1, align: 'start' })), { any: short.map(fits => ({ ...fits, not: true })) })), frame({ width: 'fill', height: 46 }))

const disk = when(stack({ axis: 'vertical', align: 'stretch', gap: 5 },
  between(words('Storage', 11, 'tertiary'), baseline(
    value(field('free'), { unit: field('freeUnit'), unitStyle: 'compact', typography: { size: 11 }, unitTypography: { size: 11 } }), words('free', 11, 'tertiary'))),
  modify(scene('fill', [
    rect(0, 0, sceneSize.width, 4, 'rail', 2),
    rect(0, 0, mapClamp(field('usedShare'), 0, 100, 0, sceneSize.width), 4, 'accent', 2),
  ], { equivalent: field('usedShare'), fallback: 'No reading' }), frame({ width: 'fill', height: 4 }), padding({ horizontal: 0, vertical: 1 }))), present('free'))

/** A bar for each of the last twelve months, this month in full colour. */
function months(height: number, labels: boolean) {
  const width = labels ? 14 : 7, floor = labels ? height - 16 : height
  return modify(scene('fill', Array.from({ length: 12 }, (_, index) => {
    const month = `${index < 6 ? 'early' : 'late'}.${index % 6}`, current = index === 11
    const x = mapClamp(index, 0, 11, 0, sub(sceneSize.width, width)), tall = mapClamp(field(`${month}.share`), 0, 1, 3, floor)
    return [
      rect(x, sub(floor, tall), width, tall, current ? 'accent' : 'past', labels ? 4 : 2.5),
      ...(labels ? [sceneText([add(x, width / 2), height - 5], field(`${month}.label`), 10, current ? 'current' : 'label', { anchor: 'middle' })] : []),
    ]
  }).flat(), { equivalent: field('month'), fallback: 'No photos' }), frame({ width: 'fill', height }))
}

/** What the widget shows, or the permission the key is missing. */
const ready = (content: WidgetNode) => stack({ axis: 'vertical', align: 'stretch', fill: true },
  when(content, present('needs', true)),
  when(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 6, fill: true },
    level(icon('key', undefined, 24), 'tertiary'),
    words('Immich key needs', 12, 'secondary'),
    text(field('needs'), 'body', { size: 12, weight: 'medium', lines: 1 })), present('needs')))

const base = widget('haku.immich.library', '1.0.0', 'Photo library', [library], {
  '2x1': capsule(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
    icon('photo_library', undefined, 24),
    stack({ axis: 'vertical', align: 'start', gap: 0 },
      when(number('photos', 16), present('needs', true)), when(words('photos', 12, 'secondary'), present('needs', true)),
      when(words('Check key', 13, 'secondary'), present('needs'))))),
  '2x2': ready(column(4, heading('photo_library', 'Photos'),
    stack({ axis: 'vertical', align: 'start', gap: 1 }, modify(stack({ axis: 'horizontal', justify: 'start', fill: true }, modify(number('photos', 32, 'light'), scaleToFill({ min: 0.6, max: 1, align: 'start' }))), frame({ width: 'fill', height: 38 })), thisMonth), disk)),
  '4x2': ready(column(8, heading('photo_library', 'Photo library', thisMonth), counts, disk)),
  '4x4': ready(column(16, heading('photo_library', 'Photo library', thisMonth), counts, months(124, true), disk)),
}, settings, palette)

const byMonth = widget('haku.immich.months', '1.0.0', 'Photos by month', [library], {
  '2x2': ready(column(8, heading('photo_camera', 'This month', undefined, false), number('month', 28, 'light'), months(46, false))),
  '4x2': ready(column(8, heading('photo_camera', 'Photos taken', baseline(number('year'), words('this year', 12, 'tertiary'))), months(98, true))),
}, settings, palette)

// Made-up numbers for the catalog and the loading skeleton.
const taken = [612, 388, 904, 455, 520, 1288, 731, 402, 640, 1010, 566, 347].map((count, index) => ({ label: 'JFMAMJJASOND'[index]!, count, share: count / 1288 }))
const sample = { reports: { library: {
  needs: null, owner: 'Mei', photos: 48213, videos: 3127, albums: 157, people: 42, month: 347, year: 7863,
  early: taken.slice(0, 6), late: taken.slice(6), free: 1.4, freeUnit: 'TB', usedShare: 64,
} } }
export const widgets = [preview(base, sample), preview(byMonth, sample)]
