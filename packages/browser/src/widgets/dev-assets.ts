// The development renderer resolves installed fixtures by opaque ID: a cover, and eight drawn pictures for lists of
// posters and stills. It never assigns an authored or reported URL to an image source.
import cover from '../../../../apps/display/src/shaders/meshGradient-dark.webp?inline'

/** Eight small landscapes, each in its own colours: `demo.picture.1` to `demo.picture.8`. */
const scenes: [sky: string, glow: string, land: string, sun: string][] = [
  ['#1f3a5f', '#d98b6a', '#17283f', '#ffe0a8'], ['#1a1238', '#6a4fa3', '#0f0a24', '#f3a65a'], ['#0b2b33', '#2f7f7a', '#071c22', '#e6f1d8'], ['#f0b04a', '#f6d38a', '#8a3b1d', '#fff3cf'],
  ['#8fb3d9', '#e4edf6', '#4a6b8f', '#ffffff'], ['#2c4a2a', '#8fb45a', '#1b2e1b', '#f4f0c0'], ['#f2c9a4', '#fbe6cf', '#c4562f', '#fff8ea'], ['#3b1f2b', '#c65b6b', '#22111a', '#ffd3c2'],
]
const pictures = scenes.map(([sky, glow, land, sun], index) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${glow}"/></linearGradient></defs>` +
  `<path fill="url(#s)" d="M0 0h480v480H0z"/><circle cx="${160 + index * 61 % 180}" cy="${190 + index * 37 % 60}" r="38" fill="${sun}"/>` +
  `<path fill="${land}" opacity=".55" d="M0 ${300 + index * 13 % 40}Q120 ${230 + index * 29 % 60} 250 310T480 280V480H0z"/><path fill="${land}" d="M0 360Q160 ${320 + index * 17 % 50} 300 370T480 350V480H0z"/></svg>`))

export function assetSource(id:unknown) {
  if (id === 'demo.cover') return cover
  const picture = typeof id === 'string' ? /^demo\.picture\.([1-8])$/.exec(id) : null
  return picture ? pictures[Number(picture[1]) - 1] : undefined
}
