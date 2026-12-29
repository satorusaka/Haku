import { assetSource } from "@haku/browser/sample-pictures"
import { widgetFootprintCorners, widgetFootprintCovers, type WidgetManifest, type WidgetRegistry } from "@haku/contracts/widgets"
import { WidgetPreview } from "@haku/renderer-react/widgets"

/** Reference tile size in the lab: an 80 px pitch with an 8 px gutter (as `fixtureEnvironment`). */
export function tileSize(footprint: string, zoom = 100) {
  const [columns = 1, rows = 1] = footprint.split("x").map(Number)
  const pitch = 80 * zoom / 100
  return { width: columns * pitch - 8, height: rows * pitch - 8, pitch, zoom }
}

/** The size a catalog card shows: 2×2 where the widget has it, since it reads best small, else its first size. */
export function catalogFootprint(manifest: WidgetManifest) {
  // A range or list (doc 36) shows at its first size.
  return manifest.layouts.some(layout => widgetFootprintCovers(layout.footprint, "2x2")) ? "2x2" : widgetFootprintCorners(manifest.layouts[0]!.footprint)[0]!
}

/**
 * A widget drawn from its own preview (doc 30, HAK-279), scaled to fit a box. Catalog cards use it, so no card shows
 * Setup or an empty tile (HAK-248).
 */
export function CatalogPreview({ manifest, footprint, registry, box, theme = "dark" }: {
  manifest: WidgetManifest; footprint: string; registry: WidgetRegistry; box: { width: number; height: number }; theme?: "dark" | "light"
}) {
  const size = tileSize(footprint)
  const scale = Math.min(1, box.width / size.width, box.height / size.height)
  return <div aria-hidden className="pointer-events-none relative shrink-0 overflow-hidden" style={{ width: box.width, height: box.height }}>
    <div className="absolute left-1/2 top-1/2" style={{ width: size.width, height: size.height,
      transform: `translate(-50%, -50%) scale(${scale})` }} data-catalog-preview={manifest.key + "@" + footprint}>
      <WidgetPreview manifest={manifest} footprint={footprint} registry={registry} resolveAsset={assetSource}
        env={{ ...size, theme, locale: "en-GB" }} />
    </div>
  </div>
}
