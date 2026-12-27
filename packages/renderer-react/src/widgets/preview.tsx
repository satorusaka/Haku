// Draw a widget before it is bound (doc 30, HAK-279): the catalog, the gallery and the CLI preview all render a widget
// from its own preview, never from household data and never as a Setup or empty tile (HAK-248).
import { previewData, standardRegistry, type WidgetManifest, type WidgetRegistry } from '@haku/contracts/widgets'
import type { WidgetEnvironment } from './model.ts'
import { previewResources } from './preview-resources.ts'
export { previewResources }
import { samplePhoto } from './photo.ts'
import { WidgetPage } from './index.tsx'

export type WidgetPreviewProps = {
  manifest: WidgetManifest
  footprint: string
  registry?: WidgetRegistry
  /** The host's look: size, zoom, theme, locale and so on. The preview supplies its own moment and zone. */
  env?: Partial<WidgetEnvironment>
  resolveAsset?: (id: unknown) => string | undefined
  /** Setting values the Owner has chosen already; they win over the preview's own. */
  settings?: Record<string, unknown>
}

/** A widget drawn from its preview at one footprint: inert, pinned to the preview's moment, with no motion clock. */
export function WidgetPreview({ manifest, footprint, registry = standardRegistry, env, resolveAsset, settings }: WidgetPreviewProps) {
  const data = previewData(manifest, footprint, registry)
  return <WidgetPage manifest={manifest} footprint={footprint} registry={registry} settings={{ ...data.settings, ...settings }}
    photo={{ ...samplePhoto, src: resolveAsset?.('demo.photo') ?? samplePhoto.src }} resources={previewResources(manifest, data, registry)} {...(resolveAsset ? { resolveAsset } : {})}
    env={{ ...env, now: data.now, timeZone: data.timeZone, sceneNow: undefined, active: false }} />
}
