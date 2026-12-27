// The previews' sample pictures, by opaque ID: a cover, and photos of Japan for lists of posters and stills and for the
// photos setting. An authored or reported URL is never assigned to an image source. Displays never draw them, and keep
// every file of their build offline, so nothing a display imports may import this.
import cover from '../../../apps/display/src/shaders/meshGradient-dark.webp?inline'
import marina from './photos/marina.webp?url'
import sunset from './photos/city-sunset.webp?url'
import hillside from './photos/hillside-shrine.webp?url'
import cliff from './photos/sea-cliff.webp?url'
import tower from './photos/tokyo-tower.webp?url'
import shrine from './photos/shrine-rope.webp?url'
import fuji from './photos/fuji-town.webp?url'
import blossom from './photos/blossom.webp?url'
import pagoda from './photos/fuji-pagoda.webp?url'

/** `demo.picture.1` to `demo.picture.8`. */
const pictures = [marina, sunset, hillside, cliff, tower, shrine, fuji, blossom]

export function assetSource(id:unknown) {
  if (id === 'demo.cover') return cover
  if (id === 'demo.photo') return pagoda
  const picture = typeof id === 'string' ? /^demo\.picture\.([1-8])$/.exec(id) : null
  return picture ? pictures[Number(picture[1]) - 1] : undefined
}
