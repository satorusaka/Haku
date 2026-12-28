// Pictures for the extensions' sample data, all free to show: the site's own film photos and old paintings.
import type { WidgetData } from '../haku'

const covers = ['art-starry-night', '12-hokusai-great-wave', 'art-pearl', 'art-almond', 'art-degas', 'japan-sea-cliff'],
  views = ['japan-marina', 'japan-city-night', 'japan-fuji-clouds', 'japan-blossom', 'japan-sea-cliff', 'japan-tokyo-tower'],
  posters = ['art-starry-night', 'japan-tokyo-tower', 'japan-blossom', 'art-almond', 'japan-city-night', 'japan-fuji-pagoda', 'japan-sea-cliff', '12-hokusai-great-wave'],
  titles = ['The Long Orbit', 'Night Ferry', 'Moss', 'Paper Foxes', 'Kestrel', 'Harbour Lights', 'Salt & Cedar', 'Low Tide'],
  faces = ['art-pearl', 'art-degas', 'art-almond', 'japan-fuji-clouds', 'art-starry-night', 'japan-blossom']

const numbered = (data: WidgetData, names: string[]): WidgetData =>
  JSON.parse(JSON.stringify(data).replace(/demo\.picture\.(\d+)/g, (_, n) => 'pic:' + names[(Number(n) - 1) % names.length]))

export function withPictures(slug: string, data: WidgetData): WidgetData {
  if (slug === 'music-assistant') return numbered(data, covers)
  if (slug === 'feeds') return numbered(data, views)
  const widgets = structuredClone(data.widgets) as Record<string, any>
  // What is being watched and what comes next are different films.
  for (const [key, widget] of Object.entries(widgets))
    if (/\.(continue|way|recent)$/.test(key))
      widget.preview = JSON.parse(JSON.stringify(widget.preview).replace(/demo\.picture\.(\d+)/g, (_, n) => 'demo.picture.' + (Number(n) + (key.endsWith('recent') ? 5 : 3))))
  if (slug === 'anilist') {
    let face = 0
    const fill = (value: any): void => {
      if (!value || typeof value !== 'object') return
      for (const slot of ['poster', 'still', 'image', 'picture'])
        if (value[slot] === null && value.title) value[slot] = 'pic:' + posters[Math.max(0, titles.indexOf(value.title))]
      if (value.face === null) value.face = 'pic:' + faces[face++ % faces.length]
      Object.values(value).forEach(fill)
    }
    Object.values(widgets).forEach(widget => fill(widget.preview.reports))
  }
  return { ...data, widgets }
}
