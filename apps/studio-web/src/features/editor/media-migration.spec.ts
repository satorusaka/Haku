import { expect, it } from "vitest"
import builtins from "@haku/sdk/builtins"
import { catalogOf } from "./catalog"
import { parkRetiredMediaSize } from "./media-migration"
import { editorSample } from "./sample"

it("parks only the retired Media placements and preserves the widget's settings and bindings", () => {
  const definitionId = "00000000-0000-4000-8000-000000000097"
  const instanceId = "00000000-0000-4000-8000-000000000098"
  const media = { id: instanceId, definitionId, settings: { label: "Office speaker" }, bindings: { media: null } }
  const catalog = catalogOf([{ id: definitionId, key: "haku.media", title: "Media", manifest: builtins.media.package }])
  const draft = editorSample()
  const page = draft.configuration.pages[0]!
  page.widgets.push(media)
  const landscape = page.layouts.landscape!
  const portrait = page.layouts.portrait!
  const other = { ...landscape.placements[0]!, cols: 2, rows: 1 }
  landscape.placements = [other, { instanceId, col: 2, row: 0, cols: 2, rows: 1 }]
  portrait.placements.push({ instanceId, col: 0, row: 2, cols: 2, rows: 2 })

  const result = parkRetiredMediaSize(draft, catalog)
  const updated = result.draft.configuration.pages[0]!
  expect(result.count).toBe(1)
  expect(updated.widgets).toContainEqual(media)
  expect(updated.layouts.landscape!.placements).toEqual([other])
  expect(updated.layouts.portrait).toBe(portrait)
  expect(landscape.placements).toHaveLength(2)
  expect(parkRetiredMediaSize(result.draft, catalog).draft).toBe(result.draft)
})
