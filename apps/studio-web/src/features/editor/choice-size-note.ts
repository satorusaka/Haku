// The inspector's note under Size for a widget whose tile draws a choice (HAK-366), v2's Segmented Control note
// (HAK-142): how many options the footprint shows, read from the manifest's choice `limit` at that footprint, and
// whether its segments still clear the 44 px touch target on this grid.
import { gridRect, segmentedRows, targetRowsFit, type GridProfile } from "@haku/contracts"
import { conditionMatches, widgetLayoutFor, type WidgetManifest, type WidgetNode } from "@haku/contracts/widgets"
import { choiceOptions } from "@haku/renderer-react/widgets"
import { tileEnvironment } from "./catalog"

type Choice = Extract<WidgetNode, { type: "choice" }>
export type ChoiceSizeNote = { text: string; tight: boolean }

/** The choices a layout draws with these settings, reports and environment: those under conditions that hold. */
function drawnChoices(root: unknown, scope: Record<string, unknown>, found: Choice[] = []): Choice[] {
  if (Array.isArray(root)) {
    for (const item of root) drawnChoices(item, scope, found)
  } else if (root && typeof root === "object") {
    const node = root as { type?: unknown; when?: Parameters<typeof conditionMatches>[0] }
    // A node's `when` is a list of conditions; other objects use `when` for their own thing (a chart scale's `fixed.when`
    // is a setting ref), so only a list gates.
    if (Array.isArray(node.when) && !conditionMatches(node.when, scope)) return found
    if (node.type === "choice") found.push(root as Choice)
    else for (const value of Object.values(root)) drawnChoices(value, scope, found)
  }
  return found
}

/**
 * What the footprint shows of the widget's first drawn choice: "Shows up to N options at this size", or "Shows N of M
 * available options" once the bound device offers more than fit. `tight` while its segments would be narrower or
 * shorter than the touch target on this grid; chips keep their own size, so they never are.
 */
export function choiceSizeNote({ manifest, cols, rows, settings, reports, profile }: {
  manifest: WidgetManifest; cols: number; rows: number; settings: Record<string, unknown>
  /** The bound inputs' current reports, by input key; null while Studio has none. */
  reports: Record<string, unknown> | null
  /** The page's grid: its zoom picks the layout's conditions, its tile size the touch-target check. */
  profile?: GridProfile
}): ChoiceSizeNote | undefined {
  const env = profile ? tileEnvironment(profile, cols, rows) : { zoom: 100, orientation: "landscape" as const }
  const layout = widgetLayoutFor(manifest.layouts, `${cols}x${rows}`, env.orientation)
  if (!layout) return
  const scope: Record<string, unknown> = {
    ...reports,
    $env: { ...env, dark: true },
    $settings: Object.fromEntries(Object.entries(manifest.settings).map(([name, setting]) => [name, settings[name] ?? setting.default])),
  }
  const choice = drawnChoices(layout.interactive ?? layout.root, scope)[0]
  if (!choice) return
  const input = choice.action.input
  const reported = reports !== null && Object.hasOwn(reports, input)
  const eligible = choiceOptions(choice, scope).length
  const visible = Math.min(eligible, choice.limit)
  const text = eligible > visible
    ? `Shows ${visible} of ${eligible} available options at this size.`
    : `Shows up to ${choice.limit} ${choice.limit === 1 ? "option" : "options"} at this size.`
  if (!profile || choice.appearance === "chips") return { text, tight: false }
  // Without a report yet, judge the footprint at its full limit, as v2 did.
  const count = reported ? visible : visible || choice.limit
  const tile = gridRect(profile, { col: 0, row: 0, cols, rows })
  return { text, tight: !targetRowsFit(tile.width, tile.height, segmentedRows(count, choice.arrangement)) }
}
