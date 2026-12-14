// The development renderer resolves a small installed raster fixture by opaque ID.
// It never assigns an authored or reported URL to an image source.
import cover from '../../../../apps/display/src/shaders/meshGradient-dark.webp?inline'
export function assetSource(id:unknown) {
  return id === 'demo.cover' ? cover : undefined
}
